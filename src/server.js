const app = require('./app');
const env = require('./config/env');

app.listen(env.port, (error) => {
  if (error) throw error;
  console.log(`FindIt is running at http://localhost:${env.port}`);
});
