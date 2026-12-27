const fs = require('fs');
const { saveConfig } = require('../config/storage');

class BaseGenerator {
  constructor(projectRoot) {
    this.projectRoot = projectRoot;
  }

  ensureDir(dir) {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  }

  writeJsonFile(filePath, data) {
    saveConfig(filePath, data);
  }

  generate() {
    throw new Error('generate() must be implemented by subclass');
  }
}

module.exports = BaseGenerator;
