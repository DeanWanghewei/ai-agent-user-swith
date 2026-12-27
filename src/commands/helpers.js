/**
 * Utility function to mask API key
 * 遮罩 API key，只显示前4位和后4位
 */
function maskApiKey(apiKey) {
  if (typeof apiKey !== 'string' || apiKey.length <= 8) return '****';
  return `${apiKey.substring(0, 4)}****${apiKey.substring(apiKey.length - 4)}`;
}

/**
 * Mask sensitive value for display
 * Shows first 2 chars + fixed 6 stars + last 2 chars for sensitive variables
 * 用于显示敏感环境变量值，前2字符+固定6星号+后2字符
 * @param {string} key - Variable name to check if sensitive
 * @param {string} value - Value to mask
 * @returns {string} Masked value or original value if not sensitive
 */
function maskEnvValue(key, value) {
  if (!key || !value) return value;

  // Check if variable name contains sensitive keywords
  const isSensitive = /key|token|secret|password|credential/i.test(key);

  if (!isSensitive) {
    return value;
  }

  // For sensitive values, show first 2 + fixed 6 stars + last 2
  const strValue = String(value);
  if (strValue.length <= 4) {
    // If value is too short, show all stars
    return '*'.repeat(strValue.length);
  }

  const firstTwo = strValue.substring(0, 2);
  const lastTwo = strValue.substring(strValue.length - 2);

  return firstTwo + '******' + lastTwo;
}

module.exports = { maskApiKey, maskEnvValue };
