// Well-known passwords and the words they are built from. A password is refused when, after
// removing digits and symbols from its end, what is left is one of these (so "Welcome2026!" and
// "password123" are both refused), or when it is on the whole-password list.
const BASE_WORDS = [
  'password', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'welcome', 'qwerty', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm', 'letmein', 'admin', 'administrator',
  'iloveyou', 'football', 'basketball', 'baseball', 'monkey', 'dragon', 'master', 'sunshine', 'princess', 'superman',
  'batman', 'trustno', 'abc', 'abcdef', 'abcdefgh', 'university', 'student', 'students', 'amman', 'jordan', 'gju',
  'changeme', 'default', 'secret', 'login', 'hello', 'freedom', 'whatever', 'shadow', 'michael', 'jessica', 'charlie',
  'mustang', 'liverpool', 'barcelona', 'realmadrid', 'lovely', 'ashley', 'bailey', 'passpass', 'test', 'testing',
  'findit', 'lostandfound',
];

const WHOLE_PASSWORDS = [
  '1234567890', '0123456789', '9876543210', '1234512345', '0000000000', '1111111111', '1q2w3e4r5t', '1qaz2wsx3edc',
  'qazwsxedc', 'zaq12wsxcde', 'q1w2e3r4t5', 'qwertyuiop', 'asdfghjkl', 'iloveyou12', 'abcdefghij', 'abcd123456',
  '12345678910', 'aaaaaaaaaa', 'password1!', 'p@ssw0rd', 'p@ssword',
];

// Digits and symbols at the end are the usual way to "strengthen" a weak word.
function stripEnding(value) {
  return value.replace(/[\d\W_]+$/u, '');
}

function isCommonPassword(password) {
  const lower = password.toLowerCase();
  return WHOLE_PASSWORDS.includes(lower) || BASE_WORDS.includes(stripEnding(lower));
}

module.exports = { isCommonPassword };
