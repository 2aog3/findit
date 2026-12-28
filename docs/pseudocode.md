# FindIt – Pseudocode of the Processes

CS342 Software Engineering. This is the Assignment 3 pseudocode, updated to match the code and the [Level 1 DFD](diagrams/dfd-level-1.png): processes 1.0 to 8.0 and data stores D1 to D7.

## Changes since Assignment 3

**Structure**
- 7 processes and 4 data stores became 8 and 7. New: **7.0 Handle Reports** (split from administration, now 8.0), **D5 Reports**, **D6 Security & Admin Logs**, **D7 Photo Files**.
- New external service: Have I Been Pwned (breached passwords).

**Accounts**
- Registration needs a `@gju.edu.jo` address and a first and last name.
- Stronger password rules, a breach check, account lockout and two-factor login.
- A profile page: name, WhatsApp number, password, two-factor settings.

**Items and matching**
- One "location" became campus, building, spot and optional room.
- Photos are at most 2 MB (was 5 MB), may be WebP, and are re-encoded.
- Owners can edit and delete their own open items.
- Match weights changed, and matches are now sent for new lost items as well as found ones.

**Claims and status**
- A claim has one proof text and an optional private photo.
- After approval the finder and claimant see each other's contact details.
- A claim can be linked to the claimant's own open lost report. When the found item is marked returned, that report is closed with it.
- The owner of an open lost report can close it with "I got it back". A found item is marked returned only after a claim is approved, or by an admin.

**Reports and administration**
- The `flagged` field became Reports with two kinds: suspicious item and handover problem.
- Admins hide items as well as delete them, override status, reset a student's two-factor login, and every action is logged.
- Opening a notification marks it read; viewing the list no longer does.

## Data stores

| Store | What it keeps |
|---|---|
| D1 Users | first and last name, email, password hash, role, isActive, phone, failed logins, lock time, session version, two-factor secret (encrypted), recovery code hashes |
| D2 Items | owner, type (lost / found), title, category, color, campus, building, spot, room, event date, description, photo name, status (open / claimed / returned), isHidden, returned date |
| D3 Claims | item, claimant, linked lost item (optional), proof, proof photo name, status (pending / approved / rejected), decision date |
| D4 Notifications | user, item, type, message, isRead |
| D5 Reports | item, reporter, kind (suspicious / handover), reason, status (pending / dismissed / actioned) |
| D6 Security & Admin Logs | security events (event, user, address) and admin actions (admin, action, target, summary) |
| D7 Photo Files | item photos with small copies, and claim proof photos |

## Keywords

`BEGIN … END`, `INPUT` / `OUTPUT`, `READ … FROM`, `SAVE … TO`, `UPDATE … IN`, `DELETE … FROM`, `IF … THEN … ELSE IF … ELSE … END IF`, `FOR EACH … END FOR`, `WHILE … END WHILE`, `CALL`, `RETURN`, and `←` (give a value to a variable).

Rules that apply everywhere:
- Every form is protected against forged requests (CSRF token).
- A logged-in session ends after 30 idle minutes, after 8 hours at most, or when the password or two-factor setting changes.
- A disabled account is logged out on its next request.
- Busy actions (sign-up, login, claims, reports, uploads, password and code attempts) are rate limited.

## Main program

```text
BEGIN FindIt
    IF visitor is not logged in THEN
        OUTPUT landing page
        INPUT choice ("Register" or "Log In")
        IF choice = "Register" THEN CALL Register
        CALL LogIn
    END IF
    WHILE user is logged in
        OUTPUT home page (3 recently found, photos first, and 3 recently lost)
        INPUT choice
        IF choice = "Report Item" THEN CALL ReportItem
        ELSE IF choice = "Browse" THEN CALL SearchItems
        ELSE IF choice = "Open an item" THEN CALL ViewItem
        ELSE IF choice = "My Items" THEN
            CALL TrackItemStatus
            CALL ViewMyClaims
        ELSE IF choice = "Notifications" THEN CALL ViewNotifications
        ELSE IF choice = "Profile" THEN CALL ManageProfile
        ELSE IF choice = "Admin" AND role = "admin" THEN CALL AdminArea
        ELSE IF choice = "Log Out" THEN CALL LogOut
        END IF
    END WHILE
END
```

## 1.0 Manage Accounts & Security

```text
BEGIN Register
    INPUT firstName, lastName, email, password, confirmPassword
    IF a name is empty or longer than 50 characters THEN
        OUTPUT the problem
        RETURN
    END IF
    IF email is not a valid address ending in "@gju.edu.jo" THEN
        OUTPUT "Use your GJU email address"
        RETURN
    END IF
    result ← CALL CheckNewPassword(password, confirmPassword, email)
    IF result <> "OK" THEN
        OUTPUT result
        RETURN
    END IF
    READ user WHERE email = email FROM D1 Users
    IF user exists THEN
        OUTPUT "That email is already registered"
    ELSE
        SAVE new user (firstName, lastName, email, HASH(password),
             role = "student", isActive = TRUE) TO D1 Users
        OUTPUT "Account created, you can log in now"
    END IF
END

BEGIN CheckNewPassword(password, confirmPassword, email)
    IF password is shorter than 10 characters OR longer than 72 bytes THEN
        RETURN "Wrong length"
    END IF
    IF password is a common word, even with digits or symbols added at the end THEN
        RETURN "Too common"
    END IF
    IF password = email OR password = the part before "@" THEN
        RETURN "Cannot be your email"
    END IF
    IF password <> confirmPassword THEN RETURN "Passwords do not match"

    // Only the first 5 characters of the hash leave the server
    hash ← SHA1(password)
    OUTPUT first 5 characters of hash TO Have I Been Pwned
    INPUT list of matching hash endings
    IF the rest of hash is in the list THEN RETURN "Found in a data breach"
    // If the service does not answer, the password is accepted
    RETURN "OK"
END

BEGIN LogIn
    INPUT email, password
    IF this address had 5 failed logins in 15 minutes THEN
        OUTPUT "Too many attempts, try again later"
        RETURN
    END IF
    user ← CALL AuthenticateUser(email, password)
    IF user = NULL THEN
        // The same message for every failure, so nobody learns which emails exist
        OUTPUT "Email or password is incorrect"
    ELSE IF user.isActive = FALSE THEN
        OUTPUT "This account has been disabled"
    ELSE IF user has two-factor login on THEN
        CALL EnterTwoFactorCode(user)
    ELSE
        CALL StartSession(user)
    END IF
END

BEGIN AuthenticateUser(email, password)
    READ user WHERE email = email FROM D1 Users
    IF user does not exist THEN
        compare password with a dummy hash   // takes the same time
        SAVE "failed login" TO D6 Logs
        RETURN NULL
    END IF
    IF user is locked THEN
        SAVE "blocked login" TO D6 Logs
        RETURN NULL                          // even if the password is right
    END IF
    IF password does not match user.passwordHash THEN
        CALL CountFailure(user)
        RETURN NULL
    END IF
    RETURN user
END

BEGIN CountFailure(user)
    IF an earlier lock has ended THEN UPDATE user.failedLogins ← 0 IN D1 Users
    UPDATE user.failedLogins ← user.failedLogins + 1 IN D1 Users
    SAVE "failed login" or "wrong code" TO D6 Logs
    IF user.failedLogins >= 5 THEN
        UPDATE user.lockedUntil ← now + 15 minutes IN D1 Users
        SAVE "account locked" TO D6 Logs
    END IF
END

BEGIN EnterTwoFactorCode(user)
    // The user is not logged in yet; this step expires after 5 minutes
    WHILE the step has not expired AND user is not locked
        INPUT code
        IF CALL CheckSecondFactor(user, code) THEN
            CALL StartSession(user)
            RETURN
        END IF
        CALL CountFailure(user)
        OUTPUT "That code is not correct"
    END WHILE
    OUTPUT login page
END

BEGIN CheckSecondFactor(user, code)
    IF code is 6 digits THEN
        IF code matches the authenticator secret AND was not used before THEN
            UPDATE last used code IN D1 Users
            RETURN TRUE
        END IF
    ELSE IF code is an unused recovery code THEN
        UPDATE recovery code ← used IN D1 Users
        SAVE "recovery code used" TO D6 Logs   // when logging in
        RETURN TRUE
    END IF
    RETURN FALSE
END

BEGIN StartSession(user)
    UPDATE user.failedLogins ← 0 IN D1 Users
    start a session with a new id
    SAVE "login" TO D6 Logs
    OUTPUT "Welcome, " + user.name
END

BEGIN LogOut
    end the session
    OUTPUT login page
END

BEGIN ManageProfile
    READ user FROM D1 Users
    OUTPUT name, WhatsApp number, recovery codes left (warn at 3 or fewer)
    INPUT choice ("Name", "Number", "Password" or "Two-factor")
    IF choice = "Name" THEN
        INPUT firstName, lastName
        UPDATE name IN D1 Users
    ELSE IF choice = "Number" THEN
        INPUT country, number (or "remove")
        IF number is given AND not valid for the country THEN
            OUTPUT "Enter a valid number"
        ELSE
            UPDATE phone ← number in international form, or NULL IN D1 Users
        END IF
    ELSE IF choice = "Password" THEN
        CALL ChangePassword
    ELSE
        CALL ManageTwoFactor
    END IF
END

BEGIN ChangePassword
    INPUT currentPassword, newPassword, confirmPassword
    IF currentPassword is wrong THEN
        OUTPUT "Your current password is not correct"
    ELSE IF newPassword = currentPassword THEN
        OUTPUT "Choose a new password"
    ELSE IF CALL CheckNewPassword(newPassword, confirmPassword, email) <> "OK" THEN
        OUTPUT the problem
    ELSE
        UPDATE passwordHash ← HASH(newPassword) IN D1 Users
        end every other session
        SAVE "password changed" TO D6 Logs
    END IF
END

BEGIN ManageTwoFactor
    IF two-factor is off THEN
        INPUT currentPassword                  // so an unlocked computer is not enough
        IF currentPassword is wrong THEN RETURN
        secret ← new random secret
        OUTPUT QR code and secret
        INPUT code
        IF code does not match secret THEN RETURN
        codes ← 10 new recovery codes
        UPDATE encrypted secret, hashes of codes IN D1 Users
        end every other session
        SAVE "two-factor on" TO D6 Logs
        OUTPUT codes                           // shown only once
    ELSE
        INPUT choice ("New codes" or "Turn off")
        IF choice = "New codes" THEN
            INPUT code                         // the password alone is not enough
            IF CALL CheckSecondFactor(user, code) THEN
                UPDATE old codes ← 10 new ones IN D1 Users
                SAVE "codes replaced" TO D6 Logs
                OUTPUT new codes
            END IF
        ELSE IF role = "admin" THEN
            OUTPUT "Admins must keep two-factor login on"
        ELSE
            INPUT currentPassword, code
            IF both are correct THEN
                UPDATE two-factor ← off IN D1 Users
                end every other session
                SAVE "two-factor off" TO D6 Logs
            END IF
        END IF
    END IF
END
```

## 2.0 Report & Manage Items

```text
BEGIN ReportItem
    INPUT type ("lost" or "found"), title, category, color, campus, building,
          spot, room (optional), eventDate, description, photo (optional)
    result ← CALL CheckItemForm(all fields)
    IF result <> "OK" THEN
        OUTPUT result
        RETURN
    END IF
    photoName ← NULL
    IF photo is given THEN
        photoName ← CALL SavePhoto(photo)
        IF the photo was refused THEN RETURN the problem
    END IF
    SAVE new item (current user, type, fields, photoName,
         status = "open", isHidden = FALSE) TO D2 Items
    OUTPUT report confirmation
    CALL CheckForMatches(new item)              // process 3.0
END

BEGIN CheckItemForm(fields)
    IF title is empty or over 120 characters THEN RETURN the problem
    IF description is empty or over 2000 characters THEN RETURN the problem
    IF category, color, campus, building or spot is not from its list THEN RETURN the problem
    IF building or spot does not belong to the campus THEN RETURN the problem
    IF room is given AND (the building has no rooms OR room does not start
       with the building's letter or "SI" followed by 3 digits) THEN
        RETURN "Wrong room"
    END IF
    IF eventDate is not a real date, or before 2000, or in the future THEN
        RETURN "Enter a valid date"
    END IF
    RETURN "OK"
END

BEGIN SavePhoto(photo)
    IF photo is over 2 MB OR its first bytes are not JPEG, PNG or WebP THEN
        RETURN an error
    END IF
    IF photo is over 10,000 pixels on a side OR over 50 million pixels THEN
        RETURN an error
    END IF
    re-encode as WebP, at most 1600 px       // removes hidden data such as GPS
    make a small 480 px copy                 // item photos only
    SAVE both TO D7 Photo Files under a random name
    RETURN the name
END

BEGIN EditOwnItem(itemId)
    READ item FROM D2 Items
    IF item.owner <> current user THEN RETURN "Not your item"
    IF item.status <> "open" THEN RETURN "Only open items can be changed"
    INPUT new fields, new photo or "remove photo"     // the type cannot change
    IF CALL CheckItemForm(new fields) <> "OK" THEN RETURN the problem
    IF a new photo is given THEN CALL SavePhoto(new photo)
    UPDATE item IN D2 Items
    IF the photo was replaced or removed THEN
        DELETE old photo FROM D7 Photo Files
    END IF
END

BEGIN DeleteOwnItem(itemId)
    READ item FROM D2 Items
    IF item.owner <> current user OR item.status <> "open" THEN
        RETURN "Cannot delete this item"
    END IF
    READ proof photo names of its claims FROM D3 Claims
    DELETE item FROM D2 Items                 // its claims and reports go with it; a claim linked to it only loses the link
    DELETE item photo and proof photos FROM D7 Photo Files
END
```

## 3.0 Search, View & Match Items

```text
BEGIN SearchItems
    INPUT keyword, type, category, color, campus, building, spot, room,
          fromDate, toDate, status          // every filter is optional
    IF status is not given THEN status ← "open"
    READ items WHERE not hidden AND every given filter matches FROM D2 Items
    SORT by newest first
    IF there are none THEN
        OUTPUT "No items found"
    ELSE
        OUTPUT 12 items per page, with small photos from D7 Photo Files
    END IF
END

BEGIN ViewItem(itemId)
    READ item FROM D2 Items
    IF item does not exist OR (item is hidden AND the user is not its owner
       or an admin) THEN
        OUTPUT "Page not found"
        RETURN
    END IF
    READ reporter's name FROM D1 Users        // never the email here
    OUTPUT item details, reporter's name
    OUTPUT photo FROM D7 Photo Files          // same visibility rule
    IF the user owns the item AND item.status = "open" THEN
        CALL SuggestMatches(item)
    END IF
    offer the actions the user is allowed: claim (4.0), report (7.0),
          edit or delete (2.0), mark returned or "I got it back" (5.0)
END

BEGIN CalculateMatchScore(a, b)
    score ← 0
    IF a.category = b.category AND it is not "Other" THEN score ← score + 40
    IF a.color = b.color AND it is not "Other" THEN score ← score + 20
    IF a.campus = b.campus THEN
        IF a.building = b.building AND it is not "Other" THEN score ← score + 15
        IF a.room is given AND a.room = b.room THEN score ← score + 5
    END IF
    days ← days between a.eventDate and b.eventDate
    IF days <= 3 THEN score ← score + 20
    ELSE IF days <= 7 THEN score ← score + 10
    END IF
    RETURN score                               // 0 to 100
END

BEGIN FindMatches(item)
    matches ← empty list
    READ up to 200 items, closest dates first, WHERE type is the opposite,
         status = "open", not hidden, owner <> item.owner,
         and found date is at most 1 day before lost date FROM D2 Items
    FOR EACH other IN items
        score ← CALL CalculateMatchScore(item, other)
        IF score >= 60 THEN ADD (other, score) TO matches
    END FOR
    SORT matches by score, then newest
    RETURN matches
END

BEGIN SuggestMatches(item)
    matches ← CALL FindMatches(item)           // worked out each time, not stored
    OUTPUT the first 5 with their scores and reasons
END

BEGIN CheckForMatches(newItem)
    FOR EACH match IN CALL FindMatches(newItem)   // all of them, not only 5
        CALL SendNotification(match.owner, "match",
             "A new report may match your item", newItem)
    END FOR
END
```

## 4.0 Manage Ownership Claims

```text
BEGIN SubmitClaim(itemId)
    READ item FROM D2 Items
    IF item is hidden from the user THEN RETURN "Page not found"
    IF item.owner = current user THEN RETURN "You cannot claim your own item"
    READ open lost items of current user FROM D2 Items
    INPUT proof, proofPhoto (optional), lostItem (optional, one of those)
    IF proof is shorter than 10 or longer than 1000 characters THEN
        OUTPUT the problem
        RETURN
    END IF
    IF lostItem is given AND it is not an open lost item of the current user THEN
        OUTPUT "Choose one of your own open lost reports"
        RETURN
    END IF
    photoName ← NULL
    IF proofPhoto is given THEN
        photoName ← CALL SavePhoto(proofPhoto)   // no small copy
        IF the photo was refused THEN RETURN the problem
    END IF
    IF item.type <> "found" OR item.status <> "open" OR item is hidden THEN
        DELETE photoName FROM D7 Photo Files
        OUTPUT "This item can no longer be claimed"
    ELSE IF the user already claimed this item THEN
        DELETE photoName FROM D7 Photo Files
        OUTPUT "You have already claimed this item"
    ELSE
        SAVE new claim (item, current user, lostItem, proof, photoName, "pending") TO D3 Claims
        CALL SendNotification(item.owner, "new claim", claimant's name, item)
        OUTPUT "Your claim was sent to the finder"
    END IF
END

BEGIN ReviewAndRespondToClaims(claimId)
    READ claim FROM D3 Claims
    READ item FROM D2 Items
    IF item.owner <> current user THEN
        OUTPUT "Only the finder can decide"    // not even an admin
        RETURN
    END IF
    CALL VerifyOwnership(claim, item)
END

BEGIN VerifyOwnership(claim, item)
    OUTPUT claim.proof, proof photo FROM D7 Photo Files
    INPUT decision ("approve" or "reject")     // the finder compares proof and item
    IF claim.status <> "pending" OR item.status <> "open" THEN
        OUTPUT "This claim can no longer be decided"
        RETURN
    END IF
    IF decision = "approve" THEN
        IF item is hidden THEN RETURN "Cannot approve"   // it may be fake
        // All three changes happen together, or none do
        UPDATE claim.status ← "approved" IN D3 Claims
        UPDATE other pending claims on the item ← "rejected" IN D3 Claims
        UPDATE item.status ← "claimed" IN D2 Items
        CALL SendNotification(claim.claimant, "approved", item)
        FOR EACH rejected claimant
            CALL SendNotification(claimant, "rejected", item)
        END FOR
    ELSE
        UPDATE claim.status ← "rejected" IN D3 Claims
        CALL SendNotification(claim.claimant, "rejected", item)
    END IF
END

BEGIN ExchangeContactDetails(item)
    // Shown on the item page, and to the claimant on My Items
    READ approved claim of item FROM D3 Claims
    IF current user is its claimant THEN
        READ finder's email and WhatsApp number FROM D1 Users
        OUTPUT contact details
    ELSE IF current user is the finder THEN
        READ claimant's email and WhatsApp number FROM D1 Users
        OUTPUT contact details
    END IF
    // Pending and rejected claimants never see anything
END

BEGIN ViewMyClaims
    READ claims of current user on items that are not hidden FROM D3 Claims
    FOR EACH claim IN claims
        OUTPUT item title, claim status
        IF claim.status = "approved" THEN OUTPUT finder's contact details
    END FOR
END
```

## 5.0 Update & Track Item Status

Status moves one way: open → claimed (by approving a claim, 4.0) → returned. A lost report can also go straight from open to returned. Only an admin can override it (8.0), and an override does not close a linked report.

```text
BEGIN UpdateItemStatus(itemId)                 // "Mark as returned"
    READ item FROM D2 Items
    IF current user is not the finder AND role <> "admin" THEN
        OUTPUT "Not your item"
    ELSE IF item.status <> "claimed" THEN
        OUTPUT "Only a claimed item can be marked as returned"
    ELSE
        // Both changes happen together, or neither does
        UPDATE item.status ← "returned", returnedAt ← now IN D2 Items
        READ approved claim of item FROM D3 Claims
        IF the claim has a linked lost item AND that item is still open THEN
            UPDATE lostItem.status ← "returned", returnedAt ← now IN D2 Items
        END IF
        OUTPUT current item status
    END IF
END

BEGIN GotItBack(itemId)                        // the owner found it themselves
    READ item FROM D2 Items
    IF item.owner <> current user THEN RETURN "Not your item"   // not even an admin
    INPUT confirmation
    IF item.type <> "lost" OR item.status <> "open" THEN
        OUTPUT "Only your own open lost report can be closed this way"
    ELSE
        UPDATE item.status ← "returned", returnedAt ← now IN D2 Items
        OUTPUT current item status
    END IF
END

BEGIN TrackItemStatus
    READ items of current user, hidden ones too, FROM D2 Items
    IF there are none THEN
        OUTPUT "You have not reported anything"
    ELSE
        FOR EACH item IN items
            OUTPUT title, type, date, status
        END FOR
    END IF
END
```

## 6.0 Send Notifications

```text
BEGIN SendNotification(userId, type, message, item)
    SAVE new notification (userId, item, type, message, isRead = FALSE) TO D4 Notifications
    // If saving fails, the action that caused it still succeeds
END

BEGIN ViewNotifications
    READ notifications of current user FROM D4 Notifications
    OUTPUT unread count and the list, newest first, 20 per page
    INPUT choice ("Open one" or "Mark all as read")
    IF choice = "Open one" THEN
        IF the notification is not the user's THEN RETURN "Page not found"
        UPDATE notification.isRead ← TRUE IN D4 Notifications
        OUTPUT its item (or the list, if the item was deleted)
    ELSE
        UPDATE all of the user's notifications ← read IN D4 Notifications
    END IF
END
```

## 7.0 Handle Reports

```text
BEGIN ReportItemProblem(itemId)    // "Report Suspicious Item" or "Report Handover Problem"
    READ item FROM D2 Items
    IF item is hidden from the user THEN RETURN "Page not found"
    IF item.owner = current user THEN RETURN "You cannot report your own item"

    // The item's status decides the kind, not the user
    IF item.status = "open" THEN
        kind ← "suspicious"
    ELSE IF item.status = "claimed" THEN
        READ approved claim of item FROM D3 Claims
        IF current user is not its claimant THEN RETURN "You cannot report this item"
        kind ← "handover"
    ELSE
        RETURN "A returned item cannot be reported"
    END IF

    INPUT reason
    IF reason is shorter than 10 or longer than 255 characters THEN RETURN the problem
    IF the user already sent this kind of report for this item THEN
        OUTPUT "You have already reported this item"
    ELSE
        SAVE new report (item, current user, kind, reason, "pending") TO D5 Reports
        OUTPUT report confirmation
        // Nothing else changes until an admin reviews it
    END IF
END
```

## 8.0 Administer System

Every change below is saved together with a line in the admin action log (D6): both happen or neither does. A second click changes nothing.

```text
BEGIN AdminArea
    IF role <> "admin" THEN
        OUTPUT "Access denied"
        RETURN
    END IF
    IF the admin has not turned on two-factor login THEN
        OUTPUT two-factor setup page          // nothing else opens until it is on
        RETURN
    END IF
    INPUT choice
    IF choice = "Overview" THEN CALL ViewDashboard
    ELSE IF choice = "Users" THEN CALL ManageUsers
    ELSE IF choice = "Items" THEN CALL ManageItems
    ELSE IF choice = "Reports" THEN CALL ReviewReports
    ELSE CALL ViewSecurityLog
    END IF
END

BEGIN ViewDashboard
    READ counts FROM D1 Users, D2 Items, D3 Claims, D5 Reports
    READ 15 latest admin actions FROM D6 Logs
    OUTPUT users and disabled users, items by type and status, hidden items, pending claims,
           pending reports, items returned this month, latest actions
END

BEGIN ManageUsers
    READ user accounts (search by name or email, active or disabled) FROM D1 Users
    OUTPUT list of users
    INPUT userId, action ("disable", "enable" or "reset two-factor")
    IF the account is an admin's (including your own) THEN
        OUTPUT "Not allowed"
    ELSE IF action = "reset two-factor" THEN
        CALL ResetStudentTwoFactor(userId)
    ELSE
        UPDATE user.isActive ← (action = "enable") IN D1 Users
        SAVE admin action and security event TO D6 Logs
    END IF
END

BEGIN ResetStudentTwoFactor(userId)           // lost phone and lost codes
    INPUT confirmation tick box
    IF not ticked OR two-factor is off THEN RETURN the problem
    UPDATE two-factor ← off, end the student's sessions IN D1 Users
    DELETE recovery codes FROM D1 Users
    SAVE admin action and security event TO D6 Logs
END

BEGIN ManageItems
    READ items, hidden ones too, with filters FROM D2 Items
    OUTPUT list of items
    INPUT itemId, action ("hide", "unhide", "set status" or "delete")
    IF action = "hide" OR action = "unhide" THEN
        UPDATE item.isHidden IN D2 Items
    ELSE IF action = "set status" THEN
        INPUT newStatus                        // any status to any other
        UPDATE item.status ← newStatus IN D2 Items
        IF newStatus = "open" THEN
            UPDATE its approved claim ← "rejected" IN D3 Claims
        END IF
    ELSE
        READ proof photo names FROM D3 Claims
        DELETE item FROM D2 Items              // claims and reports go with it
        DELETE item photo and proof photos FROM D7 Photo Files
        SAVE security event TO D6 Logs
    END IF
    SAVE admin action TO D6 Logs
END

BEGIN ReviewReports
    READ pending reports, with reporter's name, FROM D5 Reports
    OUTPUT list                                // only admins see who reported
    FOR EACH report the admin decides on
        IF report.status <> "pending" THEN
            OUTPUT "Already reviewed"
        ELSE IF decision = "dismiss" (or "mark as handled" for a handover) THEN
            UPDATE report.status ← "dismissed" IN D5 Reports
        ELSE IF decision = "hide item" AND report.kind = "suspicious" THEN
            UPDATE item.isHidden ← TRUE IN D2 Items
            UPDATE this and other pending suspicious reports on it ← "actioned" IN D5 Reports
        ELSE
            // Hiding after a handover problem would cut the claimant off from the finder
            OUTPUT "Manage the item instead"
        END IF
        SAVE admin action TO D6 Logs
    END FOR
END

BEGIN ViewSecurityLog
    READ security events, newest first, FROM D6 Logs
    OUTPUT the events                          // never passwords or codes
END
```

## Link between the DFD, use cases and pseudocode

| DFD process | Use cases | Pseudocode | Data stores |
|---|---|---|---|
| 1.0 Manage Accounts & Security | Register, Log In, Authenticate User, Enter Two-Factor Code, Log Out, Manage Profile, Set Up Two-Factor Login | Register, CheckNewPassword, LogIn, AuthenticateUser, CountFailure, EnterTwoFactorCode, CheckSecondFactor, StartSession, LogOut, ManageProfile, ChangePassword, ManageTwoFactor | D1, D6 |
| 2.0 Report & Manage Items | Report Lost Item, Report Found Item, Upload Item Photo, Edit / Delete Own Item | ReportItem, CheckItemForm, SavePhoto, EditOwnItem, DeleteOwnItem | D2, D3, D7 |
| 3.0 Search, View & Match Items | Search Items (Filter), View Suggested Matches | SearchItems, ViewItem, CalculateMatchScore, FindMatches, SuggestMatches, CheckForMatches | D1, D2, D7 |
| 4.0 Manage Ownership Claims | Submit Ownership Claim, Link My Lost Report, Upload Proof Photo, Review & Respond to Claims, Verify Ownership, Exchange Contact Details | SubmitClaim, ReviewAndRespondToClaims, VerifyOwnership, ExchangeContactDetails, ViewMyClaims | D1, D2, D3, D7 |
| 5.0 Update & Track Item Status | Update Item Status, Track Item Status | UpdateItemStatus, GotItBack, TrackItemStatus | D2, D3 |
| 6.0 Send Notifications | View Notifications | SendNotification, ViewNotifications | D4 |
| 7.0 Handle Reports | Report Suspicious Item, Report Handover Problem | ReportItemProblem | D2, D3, D5 |
| 8.0 Administer System | View Dashboard, Manage Users, Reset Student Two-Factor, Manage Items, Review Reports, View Security Log | AdminArea, ViewDashboard, ManageUsers, ResetStudentTwoFactor, ManageItems, ReviewReports, ViewSecurityLog | D1, D2, D3, D5, D6, D7 |

Not in the DFD: the privacy page, and account deletion (a student asks by email and the maintainer runs `npm run delete-user`).
