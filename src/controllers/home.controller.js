function showHome(req, res) {
  res.render('home/index', { title: 'Home' });
}

module.exports = { showHome };
