const express = require('express');
const axios = require('axios');

const router = express.Router();

const SCHOOL_NAME = 'TrustLens';
const ARKESEL_API_KEY = 'TndkTnRCeHdLUHFXVkJDcGdST3E';

function normalizePhone(value) {
  return String(value ?? '').replace(/\D/g, '');
}

router.get('/health', (_req, res) => {
  res.json({
    success: true,
    status: 'ok',
    service: 'otp-auth',
  });
});

router.post('/auth/send-otp', async (req, res) => {
  try {
    const { phone } = req.body;

    if (!phone) {
      return res.status(400).json({
        success: false,
        message: 'Phone number is required',
      });
    }

    const normalizedPhone = normalizePhone(phone);

    const data = {
      expiry: 5,
      length: 6,
      medium: 'sms',
      message: `${SCHOOL_NAME} verification code: %otp_code%`,
      number: normalizedPhone,
      sender_id: 'TrustLens',
      type: 'numeric',
    };

    const response = await axios.post('https://sms.arkesel.com/api/otp/generate', data, {
      headers: {
        'api-key': ARKESEL_API_KEY,
      },
    });

    return res.json({
      success: true,
      message: 'OTP sent successfully',
      data: response.data,
    });
  } catch (error) {
    console.error('OTP SEND ERROR:', error.response?.data || error.message);

    return res.status(500).json({
      success: false,
      message: 'Failed to send OTP',
    });
  }
});

router.post('/auth/verify-otp', async (req, res) => {
  try {
    const { phone, otp } = req.body;

    if (!phone || !otp) {
      return res.status(400).json({
        success: false,
        message: 'Phone and OTP are required',
      });
    }

    const normalizedPhone = normalizePhone(phone);

    const data = {
      api_key: ARKESEL_API_KEY,
      code: otp,
      number: normalizedPhone,
    };

    const response = await axios.post('https://sms.arkesel.com/api/otp/verify', data, {
      headers: {
        'api-key': ARKESEL_API_KEY,
      },
    });

    if (response.data.message !== 'Successful') {
      return res.status(400).json({
        success: false,
        message: 'Invalid OTP',
      });
    }

    return res.json({
      success: true,
      message: 'OTP verified successfully',
    });
  } catch (error) {
    console.error('OTP VERIFY ERROR:', error.response?.data || error.message);

    return res.status(500).json({
      success: false,
      message: 'OTP verification failed',
    });
  }
});

module.exports = router;
