const express = require('express');

const otpRouter = require('./server/main');

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());

app.get('/', (_req, res) => {
  res.json({
    success: true,
    status: 'ok',
    service: 'trustlens-backend',
  });
});

app.use(otpRouter);

app.listen(port, () => {
  console.log(`TrustLens backend listening on port ${port}`);
});
