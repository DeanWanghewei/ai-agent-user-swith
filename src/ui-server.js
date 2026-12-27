const http = require('http');
const path = require('path');
const fs = require('fs');
const ConfigManager = require('./config');
const { validateAccount, validateBaseUrl } = require('./config/validate');
const settings = require('./config/claude-settings');
const { agentFor } = require('./agents');

class UIServer {
  constructor(port = null) {
    // Use random high port (49152-65535) if not specified
    this.port = port || this.getRandomHighPort();
    this.config = new ConfigManager();
  }

  /**
   * Get a random high port number (49152-65535)
   * These are dynamic/private ports recommended for temporary use
   */
  getRandomHighPort() {
    const MIN_PORT = 49152;
    const MAX_PORT = 65535;
    return Math.floor(Math.random() * (MAX_PORT - MIN_PORT + 1)) + MIN_PORT;
  }

  start({ open = true } = {}) {
    const server = http.createServer((req, res) => {
      this.handleRequest(req, res);
    });

    server.listen(this.port, '127.0.0.1', () => {
      console.log(`\n🚀 AIS Web UI started at: http://127.0.0.1:${this.port}`);
      console.log('Press Ctrl+C to stop the server\n');

      // Try to open browser
      if (open) this.openBrowser(`http://127.0.0.1:${this.port}`);
    });

    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        console.log(`Port ${this.port} is already in use. Trying another port...`);
        this.port = this.getRandomHighPort();
        this.start({ open });
      } else {
        console.error('Server error:', err);
      }
    });
    return server;
  }

  openBrowser(url) {
    const { exec } = require('child_process');
    const platform = process.platform;

    let command;
    if (platform === 'darwin') {
      command = `open ${url}`;
    } else if (platform === 'win32') {
      command = `start ${url}`;
    } else {
      command = `xdg-open ${url}`;
    }

    exec(command, (error) => {
      if (error) {
        console.log('Could not open browser automatically. Please open manually.');
      }
    });
  }

  handleRequest(req, res) {
    // This server can update local files and export credentials. Only its
    // own page may access it from a browser, including on loopback.
    const { host, origin } = req.headers;
    const port = req.socket.localPort;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(host) ||
        (origin && origin !== `http://${host}`) || req.headers['sec-fetch-site'] === 'cross-site') {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    const pathname = req.url.split('?')[0];
    try {
      decodeURIComponent(pathname);
    } catch {
      res.writeHead(400);
      res.end('Invalid path');
      return;
    }
    req.setEncoding('utf8');

    // Serve static HTML page
    if (pathname === '/' || pathname === '/index.html') {
      this.serveHTML(res);
      return;
    }

    // API Routes
    if (pathname === '/api/project' && req.method === 'GET') {
      this.handleProject(res);
    } else if (pathname.startsWith('/api/accounts/') && pathname.endsWith('/use') && req.method === 'POST') {
      this.handleProject(res, decodeURIComponent(pathname.slice('/api/accounts/'.length, -'/use'.length)));
    } else if (pathname === '/api/presets' && req.method === 'GET') {
      // Best-effort remote registry refresh (bounded timeout, silent fallback
      // to cache/built-ins) so the dropdown picks up new models without a release.
      require('./presets').ensureFreshPresets({ timeoutMs: 3000 })
        .then((presets) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(presets));
        })
        .catch(() => {
          const { getPresets } = require('./presets');
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(getPresets()));
        });
      return;
    } else if (pathname === '/api/accounts' && req.method === 'GET') {
      this.handleGetAccounts(req, res);
    } else if (pathname === '/api/accounts' && req.method === 'POST') {
      this.handleAddAccount(req, res);
    } else if (pathname.startsWith('/api/accounts/') && req.method === 'DELETE') {
      this.handleDeleteAccount(req, res, pathname);
    } else if (pathname.startsWith('/api/accounts/') && req.method === 'PUT') {
      this.handleUpdateAccount(req, res, pathname);
    } else if (pathname === '/api/export' && req.method === 'GET') {
      this.handleExportAll(req, res);
    } else if (pathname === '/api/import' && req.method === 'POST') {
      this.handleImportAccounts(req, res);
    } else if (pathname.startsWith('/api/accounts/') && pathname.endsWith('/check') && req.method === 'POST') {
      this.handleCheckAccount(req, res, pathname);
    } else if (pathname === '/api/mcp-servers' && req.method === 'GET') {
      this.handleGetMcpServers(req, res);
    } else if (pathname === '/api/mcp-servers' && req.method === 'POST') {
      this.handleAddMcpServer(req, res);
    } else if (pathname.startsWith('/api/mcp-servers/') && pathname.endsWith('/test') && req.method === 'POST') {
      this.handleTestMcpServer(req, res, pathname);
    } else if (pathname.startsWith('/api/mcp-servers/') && pathname.endsWith('/enable') && req.method === 'POST') {
      this.handleEnableMcpServer(req, res, pathname);
    } else if (pathname.startsWith('/api/mcp-servers/') && pathname.endsWith('/disable') && req.method === 'POST') {
      this.handleDisableMcpServer(req, res, pathname);
    } else if (pathname === '/api/mcp-servers/enabled' && req.method === 'GET') {
      this.handleGetEnabledMcpServers(req, res);
    } else if (pathname === '/api/mcp-servers/sync' && req.method === 'POST') {
      this.handleSyncMcpConfig(req, res);
    } else if (pathname.startsWith('/api/mcp-servers/') && req.method === 'PUT') {
      this.handleUpdateMcpServer(req, res, pathname);
    } else if (pathname.startsWith('/api/mcp-servers/') && req.method === 'DELETE') {
      this.handleDeleteMcpServer(req, res, pathname);
    } else if (pathname === '/api/env' && req.method === 'GET') {
      this.handleGetEnv(req, res);
    } else if (pathname === '/api/env' && req.method === 'POST') {
      this.handleSetEnv(req, res);
    } else if (pathname.startsWith('/api/env/') && req.method === 'DELETE') {
      this.handleDeleteEnv(req, res, pathname);
    } else if (pathname === '/api/env/clear' && req.method === 'POST') {
      this.handleClearEnv(req, res);
    } else {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    }
  }

  serveHTML(res) {
    const html = this.getHTMLContent();
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
  }

  handleProject(res, name) {
    res.setHeader('Content-Type', 'application/json');
    try {
      if (name !== undefined && !this.config.setProjectAccount(name)) {
        res.writeHead(404);
        return res.end(JSON.stringify({ error: 'Account not found / 账号不存在' }));
      }
      res.end(JSON.stringify(this.config.getProjectStatus()));
    } catch (error) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  handleGetAccounts(req, res) {
    try {
      const accounts = this.config.getAllAccounts();
      for (const account of Object.values(accounts)) delete account.apiKey;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(accounts));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  handleAddAccount(req, res) {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        const { name, ...accountData } = data;

        if (this.config.accountExists(name)) {
          res.writeHead(409, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: 'Account already exists / 账号名已存在，请修改名称或编辑原账号' }));
        }
        validateAccount({ ...accountData, name }, this.config.projectRoot());
        this.config.addAccount(name, accountData);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, message: 'Account added successfully' }));
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error instanceof SyntaxError ? 'Invalid JSON' : error.message }));
      }
    });
  }

  handleUpdateAccount(req, res, pathname) {
    const name = decodeURIComponent(pathname.split('/api/accounts/')[1]);

    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const accountData = JSON.parse(body);

        const saved = this.config.getAccount(name);
        if (!saved) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Account not found' }));
          return;
        }

        if (saved.type !== accountData.type) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          return res.end(JSON.stringify({ error: '更换工具请新建账号 / Create a separate account for a different tool' }));
        }
        if (!accountData.apiKey) accountData.apiKey = saved.apiKey;
        delete accountData.lastCheck;
        if (saved.type === accountData.type && (saved.apiUrl || '') === (accountData.apiUrl || '')) {
          accountData.lastCheck = saved.lastCheck;
        }
        validateAccount({ ...accountData, name }, this.config.projectRoot());
        this.config.addAccount(name, accountData);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, message: 'Account updated successfully' }));
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error instanceof SyntaxError ? 'Invalid JSON' : error.message }));
      }
    });
  }

  handleDeleteAccount(req, res, pathname) {
    const name = decodeURIComponent(pathname.split('/api/accounts/')[1]);

    try {
      if (!this.config.accountExists(name)) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Account not found' }));
        return;
      }

      this.config.removeAccount(name);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'Account deleted successfully' }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  handleExportAll(req, res) {
    try {
      const accounts = this.config.getAllAccounts();
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Content-Disposition': 'attachment; filename="ais-accounts-export.json"'
      });
      res.end(JSON.stringify({ accounts }, null, 2));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  handleImportAccounts(req, res) {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        const result = this.config.globalConfig.importAccounts(data.accounts, data.overwrite === true);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, ...result }));
      } catch (error) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error instanceof SyntaxError ? 'Invalid JSON' : error.message }));
      }
    });
  }

  handleCheckAccount(req, res, pathname) {
    const name = decodeURIComponent(pathname.slice('/api/accounts/'.length, -'/check'.length));
    res.setHeader('Content-Type', 'application/json');
    try {
      const account = this.config.getAccount(name);
      if (!account) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Account not found' }));
        return;
      }

      // Reachability only. Never send a stored key or claim authentication
      // succeeded based on an unauthenticated HEAD request.
      const target = account.apiUrl || agentFor(account.type)?.baseUrl || {
        Claude: 'https://api.anthropic.com', Codex: 'https://api.openai.com/v1'
      }[account.type];
      let done = false;
      let timer;
      const finish = (status, error = null, statusCode) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        try {
          // A probe can outlive an edit, deletion or even recreation under the
          // same name. Never attach its result to a different endpoint.
          const store = this.config.globalConfig;
          const config = store.read();
          const current = config.accounts[name];
          if (current?.id !== account.id || current.type !== account.type ||
              (current.apiUrl || '') !== (account.apiUrl || '')) {
            res.writeHead(409);
            return res.end(JSON.stringify({ error: '账号或地址已变化，请重新检测 / Account changed. Please retry.' }));
          }
          current.lastCheck = { status, error, timestamp: new Date().toISOString() };
          store.save(config);
          res.writeHead(200);
          res.end(JSON.stringify({ success: true, status, error, statusCode }));
        } catch {
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Failed to save result' }));
        }
      };
      if (!target) return finish('unstable', 'No Base URL');
      if (validateBaseUrl(target) !== true) return finish('unavailable', 'Invalid Base URL');
      const url = new URL(target);
      const client = url.protocol === 'https:' ? require('https') : http;
      const request = client.request(url, { method: 'HEAD' }, response => {
        response.resume();
        finish(response.statusCode < 500 ? 'available' : 'unstable', null, response.statusCode);
      });
      request.on('error', error => finish('unavailable', error.code || 'Connection error'));
      // A socket idle timeout does not include DNS and connection setup.
      timer = setTimeout(() => {
        request.destroy();
        finish('unavailable', 'Connection timeout');
      }, 3000);
      res.once('close', () => {
        clearTimeout(timer);
        if (done) return;
        done = true;
        request.destroy();
      });
      request.end();
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'unavailable', error: 'Invalid configuration' }));
    }
  }

  handleGetMcpServers(req, res) {
    try {
      const servers = this.config.getAllMcpServers();
      const enabledServers = this.config.getEnabledMcpServers();

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ servers, enabledServers }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  handleAddMcpServer(req, res) {
    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const data = JSON.parse(body);
        const { name, ...serverData } = data;

        if (!name || !serverData.type) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Name and type are required' }));
          return;
        }

        // Validate based on type
        if (serverData.type === 'stdio' && !serverData.command) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Command is required for stdio type' }));
          return;
        }

        if ((serverData.type === 'http' || serverData.type === 'sse') && !serverData.url) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'URL is required for http/sse type' }));
          return;
        }

        // Include name in serverData to ensure consistency
        serverData.name = name;
        this.config.addMcpServer(name, serverData);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, message: 'MCP server added successfully' }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
  }

  handleUpdateMcpServer(req, res, pathname) {
    const name = decodeURIComponent(pathname.split('/api/mcp-servers/')[1]);

    let body = '';
    req.on('data', chunk => {
      body += chunk.toString();
    });

    req.on('end', () => {
      try {
        const serverData = JSON.parse(body);

        if (!this.config.getMcpServer(name)) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'MCP server not found' }));
          return;
        }

        // Include name in serverData to ensure consistency
        serverData.name = name;
        this.config.updateMcpServer(name, serverData);

        // Sync if server is enabled in current project
        const enabledServers = this.config.getEnabledMcpServers();
        if (enabledServers.includes(name)) {
          try {
            this.config.syncMcpConfig();
          } catch (syncError) {
            // Ignore sync errors if not in a project
          }
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, message: 'MCP server updated successfully' }));
      } catch (error) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: error.message }));
      }
    });
  }

  handleDeleteMcpServer(req, res, pathname) {
    const name = decodeURIComponent(pathname.split('/api/mcp-servers/')[1]);

    try {
      if (!this.config.getMcpServer(name)) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'MCP server not found' }));
        return;
      }

      // Remove from project if enabled
      const isEnabled = this.config.isMcpServerEnabledInCurrentProject(name);
      if (isEnabled) {
        this.config.removeMcpServerFromCurrentProject(name);
        try {
          this.config.syncMcpConfig();
        } catch (syncError) {
          // Ignore sync errors
        }
      }

      this.config.removeMcpServer(name);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'MCP server deleted successfully' }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  handleTestMcpServer(req, res, pathname) {
    const name = decodeURIComponent(pathname.split('/api/mcp-servers/')[1].replace('/test', ''));

    try {
      const server = this.config.getMcpServer(name);
      if (!server) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'MCP server not found' }));
        return;
      }

      // Import test function from mcp.js
      const { spawn } = require('child_process');

      const testMcpConnection = (server) => {
        if (server.type === 'stdio') {
          return new Promise((resolve) => {
            let resolved = false;
            const safeResolve = (result) => {
              if (!resolved) {
                resolved = true;
                resolve(result);
              }
            };

            try {
              const proc = spawn(server.command, server.args || [], {
                env: { ...process.env, ...server.env },
                stdio: ['pipe', 'pipe', 'pipe']
              });

              const timeout = setTimeout(() => {
                if (!resolved) {
                  proc.kill();
                  safeResolve({ success: false, error: 'Connection timeout (5s)' });
                }
              }, 5000);

              proc.on('error', (err) => {
                clearTimeout(timeout);
                safeResolve({ success: false, error: `Failed to start process: ${err.message}` });
              });

              proc.on('spawn', () => {
                clearTimeout(timeout);
                proc.kill();
                safeResolve({ success: true, message: 'Process spawned successfully' });
              });

              let hasOutput = false;
              proc.stdout.on('data', () => {
                if (!hasOutput) {
                  hasOutput = true;
                  clearTimeout(timeout);
                  proc.kill();
                  safeResolve({ success: true, message: 'Process started and producing output' });
                }
              });

              proc.on('exit', (code) => {
                clearTimeout(timeout);
                if (!resolved) {
                  if (code === 0) {
                    safeResolve({ success: true, message: 'Process exited cleanly' });
                  } else {
                    safeResolve({ success: false, error: `Process exited with code ${code}` });
                  }
                }
              });
            } catch (error) {
              safeResolve({ success: false, error: `Exception: ${error.message}` });
            }
          });
        } else if (server.type === 'http' || server.type === 'sse') {
          return new Promise((resolve) => {
            try {
              const https = require('https');
              const http = require('http');
              const url = new URL(server.url);
              const client = url.protocol === 'https:' ? https : http;

              const options = {
                method: 'GET',
                headers: {
                  ...server.headers
                },
                timeout: 5000
              };

              const req = client.request(server.url, options, (res) => {
                if (res.statusCode >= 200 && res.statusCode < 500) {
                  resolve({ success: true, message: `Server is reachable (HTTP ${res.statusCode})` });
                } else {
                  resolve({ success: false, error: `Server responded with HTTP ${res.statusCode}` });
                }
                res.resume();
              });

              req.on('error', (err) => {
                resolve({ success: false, error: `Connection failed: ${err.message}` });
              });

              req.on('timeout', () => {
                req.destroy();
                resolve({ success: false, error: 'Connection timeout (5s)' });
              });

              req.end();
            } catch (error) {
              resolve({ success: false, error: `Exception: ${error.message}` });
            }
          });
        } else {
          return Promise.resolve({ success: false, error: `Unsupported server type: ${server.type}` });
        }
      };

      testMcpConnection(server).then(result => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      });
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: error.message }));
    }
  }

  handleEnableMcpServer(req, res, pathname) {
    const name = decodeURIComponent(pathname.split('/api/mcp-servers/')[1].replace('/enable', ''));

    try {
      this.config.enableProjectMcpServer(name);
      this.config.syncMcpConfig();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'MCP server enabled successfully' }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  handleDisableMcpServer(req, res, pathname) {
    const name = decodeURIComponent(pathname.split('/api/mcp-servers/')[1].replace('/disable', ''));

    try {
      this.config.disableProjectMcpServer(name);
      this.config.syncMcpConfig();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, message: 'MCP server disabled successfully' }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  handleGetEnabledMcpServers(req, res) {
    try {
      const enabledServers = this.config.getEnabledMcpServers();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ enabledServers }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  handleSyncMcpConfig(req, res) {
    try {
      const result = this.config.syncMcpConfig();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: true, result }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  handleGetEnv(req, res) {
    res.setHeader('Content-Type', 'application/json');
    try {
      const levels = new URL(req.url, 'http://localhost').searchParams.getAll('level');
      const level = levels[0] ?? 'all';
      if (levels.length > 1 || !['all', 'user', 'project'].includes(level)) {
        throw new Error('Invalid level / 请选择 all、project 或 user');
      }
      const result = { project: null, user: null };
      const root = this.config.findProjectRoot();
      if (root && level !== 'user') {
        const { file, env } = settings.envScope(this.config, 'project');
        result.project = { path: root, configPath: file, env };
      }
      if (level !== 'project') {
        const { file, env } = settings.envScope(this.config, 'user');
        result.user = { configPath: file, env };
      }
      res.end(JSON.stringify(result));
    } catch (error) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  async handleSetEnv(req, res, clear = false) {
    res.setHeader('Content-Type', 'application/json');
    try {
      let body = '';
      for await (const chunk of req) body += chunk;
      const data = JSON.parse(body);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid JSON');
      const { key, value, level = clear ? undefined : 'user' } = data;
      const query = new URL(req.url, 'http://localhost').searchParams.getAll('level');
      if (query.length > 1 || (query.length && query[0] !== data.level)) {
        throw new Error('Please specify level in the JSON body / 请在请求体指定配置范围');
      }
      if (!clear && (!settings.validKey(key) || !settings.validValue(value))) {
        throw new Error('Invalid name or value / 请输入大写变量名和非空字符串值');
      }
      const scope = settings.envScope(this.config, level);
      if (clear) {
        for (const name of Object.keys(scope.env)) delete scope.env[name];
      } else {
        scope.env[key] = value;
      }
      scope.save();
      res.end(JSON.stringify({ success: true, message: clear
        ? 'Environment variables cleared successfully' : 'Environment variable set successfully' }));
    } catch (error) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: error instanceof SyntaxError ? 'Invalid JSON' : error.message }));
    }
  }

  handleDeleteEnv(req, res, pathname) {
    res.setHeader('Content-Type', 'application/json');
    try {
      const levels = new URL(req.url, 'http://localhost').searchParams.getAll('level');
      const key = decodeURIComponent(pathname.slice('/api/env/'.length));
      if (levels.length > 1 || !settings.validKey(key)) throw new Error('Invalid level or variable name');
      const scope = settings.envScope(this.config, levels[0] ?? 'user');
      if (!Object.hasOwn(scope.env, key)) {
        res.writeHead(404);
        return res.end(JSON.stringify({ error: 'Environment variable not found' }));
      }
      delete scope.env[key];
      scope.save();
      res.end(JSON.stringify({ success: true, message: 'Environment variable deleted successfully' }));
    } catch (error) {
      res.writeHead(400);
      res.end(JSON.stringify({ error: error.message }));
    }
  }

  handleClearEnv(req, res) {
    // Clearing always requires the caller to explicitly choose a target.
    return this.handleSetEnv(req, res, true);
  }

  getHTMLContent() {
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>AIS - Account Manager</title>
    <style>
        ${fs.readFileSync(path.join(__dirname, 'ui', 'accounts.css'), 'utf8')}

        .modal {
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: var(--modal-bg);
            z-index: 1000;
            align-items: center;
            justify-content: center;
        }

        .modal.active {
            display: flex;
        }

        .modal-content {
            background: var(--card-bg);
            border-radius: 10px;
            padding: 30px;
            max-width: 760px;
            width: 92%;
            max-height: 90vh;
            overflow-y: auto;
        }

        .modal-header {
            font-size: 1.5rem;
            font-weight: 600;
            margin-bottom: 20px;
            color: var(--text-primary);
        }

        .form-group {
            margin-bottom: 15px;
        }

        .form-group label {
            display: block;
            margin-bottom: 5px;
            font-weight: 500;
            color: var(--text-secondary);
        }

        .form-group input,
        .form-group select,
        .form-group textarea {
            width: 100%;
            padding: 10px;
            border: 1px solid var(--input-border);
            border-radius: 5px;
            font-size: 14px;
            background: var(--input-bg);
            color: var(--text-primary);
        }

        .form-group textarea {
            min-height: 60px;
            resize: vertical;
        }

        .form-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 0 15px;
        }

        .form-grid-full {
            grid-column: 1 / -1;
        }

        .section-header-row {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 5px;
        }

        .section-header-row label {
            margin-bottom: 0;
        }

        .form-actions {
            display: flex;
            gap: 10px;
            margin-top: 20px;
        }

        .env-vars-list {
            margin-top: 10px;
        }

        .env-var-item {
            display: flex;
            gap: 5px;
            margin-bottom: 5px;
        }

        .env-var-item input {
            flex: 1;
        }

        .group-env-item {
            display: flex;
            gap: 6px;
            margin-top: 4px;
        }

        .group-env-item input {
            flex: 1;
        }

        .empty-state {
            text-align: center;
            padding: 60px 20px;
            background: var(--card-bg);
            border-radius: 10px;
        }

        .empty-state h2 {
            color: var(--text-secondary);
            margin-bottom: 10px;
        }

        .empty-state p {
            color: var(--text-tertiary);
            margin-bottom: 20px;
        }

        .toast {
            position: fixed;
            bottom: 20px;
            right: 20px;
            max-width: calc(100% - 40px);
            overflow-wrap: anywhere;
            background: #333;
            color: white;
            padding: 15px 20px;
            border-radius: 5px;
            box-shadow: 0 4px 6px rgba(0, 0, 0, 0.2);
            z-index: 2000;
            animation: slideIn 0.3s ease-out;
        }

        .toast.success {
            background: var(--accent);
            color: var(--on-accent);
        }

        .toast.error {
            background: #b13333;
        }

        .toast.warning {
            background: var(--warning-bg);
            color: var(--warning);
            border: 1px solid currentColor;
        }

        @keyframes slideIn {
            from {
                transform: translateX(100%);
                opacity: 0;
            }
            to {
                transform: translateX(0);
                opacity: 1;
            }
        }

        .hidden {
            display: none;
        }

        .model-group-item {
            border: 1px solid var(--border-color);
            border-radius: 8px;
            padding: 10px 12px;
            margin-bottom: 0;
            background: var(--input-bg);
            flex: 1 1 280px;
            min-width: 0;
        }

        #modelGroupsList {
            display: flex;
            flex-wrap: wrap;
            gap: 12px;
        }

        .model-group-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 0;
            cursor: pointer;
            user-select: none;
        }

        .model-group-name {
            display: flex;
            align-items: center;
            gap: 6px;
            flex-wrap: wrap;
            font-weight: 600;
            color: var(--text-primary);
        }

        .mg-chevron {
            display: inline-block;
            width: 12px;
            flex-shrink: 0;
            color: var(--text-tertiary);
            transition: transform 0.15s;
        }

        .model-group-item.expanded .mg-chevron {
            transform: rotate(90deg);
        }

        .model-group-body {
            display: none;
            margin-top: 12px;
        }

        .model-group-item.expanded .model-group-body {
            display: block;
        }

        .model-group-actions {
            display: flex;
            gap: 5px;
        }

        .model-group-fields {
            display: grid;
            grid-template-columns: 1fr;
            gap: 8px;
        }

        .model-group-fields input {
            font-size: 13px;
            padding: 8px;
        }

        .model-group-fields label {
            font-size: 11px;
            color: var(--text-tertiary);
            margin-bottom: 3px;
        }

        .active-badge {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 12px;
            font-size: 11px;
            font-weight: 600;
            background: var(--accent);
            color: var(--on-accent);
            margin-left: 8px;
        }

    </style>
</head>
<body>
    <div class="container">
        <header class="header">
            <h1>
                <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                    <rect width="32" height="32" rx="9" fill="var(--accent)"/>
                    <path d="M7 12h18l-5-5M25 20H7l5 5" stroke="var(--on-accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
                </svg>
                <span data-i18n="title">AIS 账号管理器</span>
            </h1>
            <div class="settings-bar">
                <label class="theme-switch">
                    <span id="themeSwitchLabel" data-i18n="themeLabel">深色</span>
                    <input type="checkbox" id="themeToggle" onchange="toggleTheme()">
                    <span class="theme-slider"></span>
                </label>
                <button class="btn btn-secondary btn-small" onclick="toggleLanguage()" id="langToggle">English</button>
            </div>
        </header>

        <!-- Tab Navigation -->
        <div class="tab-navigation">
            <button class="tab-btn active" id="accountsTabBtn" data-i18n="accountsTab">账号管理</button>
            <button class="tab-btn" id="mcpTabBtn" data-i18n="mcpTab">MCP 服务器</button>
            <button class="tab-btn" id="envTabBtn" data-i18n="envTab">环境变量</button>
        </div>

        <!-- Accounts Tab -->
        <div id="accountsTab" class="tab-content active">
            <template id="copyIcon">
                <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
                    <rect x="5" y="5" width="9" height="9" rx="2"/>
                    <path d="M3 10H2V2h8v1"/>
                </svg>
            </template>
            <div class="project-panel">
                <div class="project-title">
                    <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
                        <path d="M2 5q0-2 2-2h4l2 2h6q2 0 2 2v8q0 2-2 2H4q-2 0-2-2z"/>
                    </svg>
                    <strong data-i18n="project">当前项目</strong>
                    <code id="projectPath" aria-live="polite"></code>
                    <button id="refresh" class="btn-icon" onclick="loadAccounts()">
                        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
                            <path d="M17 8A7 7 0 1 0 17 13M17 3v5h-5"/>
                        </svg>
                    </button>
                </div>
                <div id="bindings" aria-live="polite"></div>
            </div>
            <div class="controls">
                <div class="search-box">
                    <input type="search" id="searchInput" data-i18n-placeholder="searchPlaceholder" placeholder="搜索账号、#ID、工具、模型或地址…">
                </div>
                <div class="filter-box">
                    <select id="typeFilter" onchange="renderAccounts()">
                        <option value="" data-i18n="allTypes">所有类型</option>
                        <option value="cc">Claude Code + CCR + Other</option>
                        <option value="Claude">Claude Code</option>
                        <option value="Codex">Codex</option>
                        <option value="CCR">CCR</option>
                        <option value="Droids">Droids</option>
                        <option value="Other" data-i18n="other">其他</option>
                        <optgroup id="agentFilterOptions"></optgroup>
                    </select>
                </div>
                <div class="view-toggle">
                    <button class="view-toggle-btn active" id="gridViewBtn" onclick="switchView('grid')" title="块视图">
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1 1h6v6H1zM9 1h6v6H9zM1 9h6v6H1zM9 9h6v6H9z"/></svg>
                    </button>
                    <button class="view-toggle-btn" id="listViewBtn" onclick="switchView('list')" title="列表视图">
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1 2h14v2H1zM1 7h14v2H1zM1 12h14v2H1z"/></svg>
                    </button>
                </div>
                <button class="btn btn-primary" onclick="showAddModal()" data-i18n="addAccount">+ 添加账号</button>
                <button class="btn btn-secondary" onclick="exportAccounts()" data-i18n="exportAll">导出全部</button>
                <button class="btn btn-secondary" onclick="document.getElementById('importFile').click()" data-i18n="import">导入</button>
                <input type="file" id="importFile" accept=".json" style="display: none" onchange="importAccounts(this)">
            </div>

            <div id="accountsContainer" class="accounts-grid"></div>
            <div id="emptyState" class="empty-state hidden">
                <h2 data-i18n="noAccounts">还没有账号</h2>
                <p data-i18n="getStarted">添加后选择「保存并使用」，即可为当前项目配置对应工具。</p>
                <button class="btn btn-primary" onclick="showAddModal('Claude')">+ Claude Code</button>
                <button class="btn btn-primary" onclick="showAddModal('Codex')">+ Codex</button>
                <select id="addAgent" class="btn btn-secondary" onchange="if (this.value) showAddModal(this.value); this.value = ''">
                    <option value="" data-i18n="moreAgents">+ 更多工具</option>
                </select>
            </div>
        </div>
        <!-- End Accounts Tab -->

        <!-- MCP Tab -->
        <div id="mcpTab" class="tab-content">
            <div class="controls">
                <div class="search-box">
                    <input type="text" id="mcpSearchInput" data-i18n-placeholder="searchMcpPlaceholder" placeholder="搜索 MCP 服务器...">
                </div>
                <div class="filter-box">
                    <select id="mcpTypeFilter" onchange="renderMcpServers()">
                        <option value="" data-i18n="allTypes">所有类型</option>
                        <option value="stdio">stdio</option>
                        <option value="sse">sse</option>
                        <option value="http">http</option>
                    </select>
                </div>
                <div class="view-toggle">
                    <button class="view-toggle-btn active" id="mcpGridViewBtn" onclick="switchMcpView('grid')" title="块视图">
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1 1h6v6H1zM9 1h6v6H9zM1 9h6v6H1zM9 9h6v6H9z"/></svg>
                    </button>
                    <button class="view-toggle-btn" id="mcpListViewBtn" onclick="switchMcpView('list')" title="列表视图">
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M1 2h14v2H1zM1 7h14v2H1zM1 12h14v2H1z"/></svg>
                    </button>
                </div>
                <button class="btn btn-primary" onclick="showAddMcpModal()" data-i18n="addMcpServer">+ 添加 MCP 服务器</button>
                <button class="btn btn-secondary" onclick="syncMcpConfig()" data-i18n="syncMcp">同步配置</button>
            </div>

            <div id="mcpServersContainer" class="accounts-grid"></div>
            <div id="mcpEmptyState" class="empty-state hidden">
                <h2 data-i18n="noMcpServers">还没有 MCP 服务器</h2>
                <p data-i18n="getMcpStarted">开始添加你的第一个 MCP 服务器吧</p>
                <button class="btn btn-primary" onclick="showAddMcpModal()" data-i18n="addMcpServer">+ 添加 MCP 服务器</button>
            </div>
        </div>
        <!-- End MCP Tab -->

        <!-- Env Tab -->
        <div id="envTab" class="tab-content">
            <div class="controls">
                <div class="filter-box">
                    <select id="envLevelFilter" onchange="renderEnvVars()">
                        <option value="all" data-i18n="allLevels">所有级别</option>
                        <option value="project" data-i18n="projectLevel">项目级别</option>
                        <option value="user" data-i18n="userLevel">用户级别</option>
                    </select>
                </div>
                <button class="btn btn-primary" onclick="showAddEnvModal()" data-i18n="addEnvVar">+ 添加环境变量</button>
            </div>

            <p id="envLoadError" role="alert"></p>
            <div id="envContainer" class="env-container"></div>
            <div id="envEmptyState" class="empty-state hidden">
                <h2 data-i18n="noEnvVars">还没有环境变量</h2>
                <p data-i18n="getEnvStarted">开始添加你的第一个环境变量吧</p>
                <button class="btn btn-primary" onclick="showAddEnvModal()" data-i18n="addEnvVar">+ 添加环境变量</button>
            </div>
        </div>
        <!-- End Env Tab -->
    </div>

    <!-- Add/Edit Account Modal -->
    <dialog id="accountModal" class="modal-content" aria-labelledby="modalTitle">
        <div class="modal-header" id="modalTitle" data-i18n="addAccountTitle">添加账号</div>
        <form id="accountForm" onsubmit="saveAccount(event)">
            <div class="form-grid">
                <div class="form-group">
                    <label for="accountType" data-i18n="type">类型 *</label>
                    <select id="accountType" required onchange="changeAccountType()">
                        <option value="Claude">Claude Code (CC)</option>
                        <option value="Codex">Codex CLI</option>
                        <option value="CCR">CCR</option>
                        <option value="Droids">Droids</option>
                        <option value="Other" data-i18n="other">其他</option>
                        <optgroup id="agentTypeOptions"></optgroup>
                    </select>
                </div>
                <div class="form-group">
                    <label for="accountName" data-i18n="accountName">账号名称 *</label>
                    <input id="accountName" required data-i18n-placeholder="accountNamePlaceholder" autocomplete="off">
                </div>
                <div id="launcherInfo" class="form-grid-full" role="status" hidden>
                    <p id="launcherHint"></p>
                    <p id="agentHint"></p>
                </div>
                <div class="form-group" id="providerGroup">
                    <label for="providerPreset" data-i18n="provider">提供商</label>
                    <select id="providerPreset" onchange="applyPreset()">
                        <option value="__custom__" data-i18n="customProvider">自定义</option>
                    </select>
                </div>
                <div class="form-group" id="authGroup">
                    <label for="authMode" data-i18n="auth">认证方式</label>
                    <select id="authMode">
                        <option value="token">Bearer · ANTHROPIC_AUTH_TOKEN</option>
                        <option value="apiKey">API Key · ANTHROPIC_API_KEY</option>
                    </select>
                </div>
                <div class="form-group form-grid-full" id="claudeDefaultGroup" hidden>
                    <label for="claudeDefault" data-i18n="simpleModel">模型</label>
                    <input id="claudeDefault" data-i18n-placeholder="simpleModelPlaceholder">
                </div>
                <div class="form-group" id="simpleModelGroup" hidden>
                    <label for="simpleModel" id="simpleModelLabel">模型</label>
                    <input id="simpleModel" autocomplete="off">
                </div>
                <div class="form-group" id="wireApiGroup" hidden>
                    <label for="wireApi" data-i18n="wire">Responses 认证</label>
                    <select id="wireApi" onchange="toggleEnvKeyField()">
                        <option value="responses" data-i18n="responses">自动注入密钥</option>
                        <option value="env" data-i18n="customKey">自定义环境变量名</option>
                    </select>
                </div>
                <div class="form-group form-grid-full" id="envKeyGroup" hidden>
                    <label for="envKey" data-i18n="envName">密钥环境变量名</label>
                    <input id="envKey" placeholder="AIS_USER_API_KEY" pattern="[A-Z_][A-Z0-9_]*">
                </div>
                <small class="form-grid-full" id="legacyChat" data-i18n="legacyChat" hidden></small>
                <small class="form-grid-full" id="presetHint" hidden></small>
                <div class="form-group form-grid-full" id="apiUrlGroup">
                    <label for="apiUrl" data-i18n="apiUrl">Base URL</label>
                    <input type="url" id="apiUrl" autocomplete="off">
                    <small id="codexHint" data-i18n="codexHint" hidden></small>
                </div>
                <div class="form-group form-grid-full">
                    <label for="apiKey" id="keyLabel">API Key *</label>
                    <input type="password" id="apiKey" required autocomplete="new-password" spellcheck="false">
                </div>
            </div>
            <details id="advancedContent">
                <summary data-i18n="advancedSettings">高级配置与备注</summary>
                <div class="form-grid">
                    <div class="form-group">
                        <label for="email" data-i18n="email">邮箱</label>
                        <input type="email" id="email" data-i18n-placeholder="emailPlaceholder">
                    </div>
                    <div class="form-group">
                        <label for="description" data-i18n="description">描述</label>
                        <textarea rows="1" id="description" data-i18n-placeholder="descriptionPlaceholder"></textarea>
                    </div>
                </div>
                <!-- Custom Environment Variables -->
                <div class="form-group" id="customEnvGroup">
                    <div class="section-header-row">
                        <label data-i18n="customEnv">自定义环境变量</label>
                        <button type="button" class="btn btn-secondary btn-small" onclick="addEnvVar()" data-i18n="addVariable">+ 添加变量</button>
                    </div>
                    <div id="envVarsList"></div>
                </div>
                <div id="modelSection" class="form-group">
                    <div class="section-header-row">
                        <label data-i18n="modelConfig">模型配置</label>
                        <button id="addModelGroupBtn" type="button" class="btn btn-secondary btn-small" onclick="addModelGroupUI()" data-i18n="addModelGroup">+ 添加模型组</button>
                    </div>
                    <!-- CCR model fields -->
                    <div id="ccrModelGroup" hidden>
                        <div style="margin-bottom: 10px;">
                            <label>Provider Name</label>
                            <input type="text" id="ccrProviderName" placeholder="例如: Local-new-api">
                        </div>
                        <div style="margin-bottom: 10px;">
                            <label>Default Model</label>
                            <input type="text" id="ccrDefaultModel" placeholder="例如: gemini-2.5-flash">
                        </div>
                        <div style="margin-bottom: 10px;">
                            <label>Background Model</label>
                            <input type="text" id="ccrBackgroundModel" placeholder="例如: gemini-2.5-flash">
                        </div>
                        <div style="margin-bottom: 10px;">
                            <label>Think Model</label>
                            <input type="text" id="ccrThinkModel" placeholder="例如: gemini-2.5-pro">
                        </div>
                    </div>
                    <!-- Model groups for Claude -->
                    <div id="claudeModelGroup" hidden>
                        <div id="modelGroupsList" style="margin-bottom: 10px;"></div>
                    </div>
                </div>
            </details>
            <p id="formError" role="alert"></p>
            <p id="boundHint" data-i18n="boundHint" hidden></p>
            <div class="form-actions">
                <button type="button" class="btn btn-secondary" onclick="closeModal()" data-i18n="cancel">取消</button>
                <button type="submit" class="btn btn-secondary" id="saveOnly" data-i18n="save">保存</button>
                <button type="submit" class="btn btn-primary" id="saveAndApply" data-i18n="saveUse">保存并使用</button>
            </div>
        </form>
    </dialog>

    <dialog id="importModal" class="modal-content" aria-labelledby="importTitle">
        <h2 class="modal-header" id="importTitle" data-i18n="importTitle">导入账号</h2>
        <form method="dialog">
            <p id="importSummary"></p>
            <ul id="importList" tabindex="0"></ul>
            <label id="importOverwriteGroup">
                <input type="checkbox" id="importOverwrite">
                <span data-i18n="overwriteHint"></span>
            </label>
            <div class="form-actions">
                <button class="btn btn-secondary" value="cancel" autofocus data-i18n="cancel">取消</button>
                <button class="btn btn-primary" value="import" data-i18n="confirmImport">确认导入</button>
            </div>
        </form>
    </dialog>

    <!-- Add/Edit MCP Server Modal -->
    <div id="mcpModal" class="modal">
        <div class="modal-content">
            <div class="modal-header" id="mcpModalTitle" data-i18n="addMcpServerTitle">添加 MCP 服务器</div>
            <form id="mcpForm" onsubmit="saveMcpServer(event)">
                <div class="form-group">
                    <label for="mcpName" data-i18n="mcpName">服务器名称 *</label>
                    <input type="text" id="mcpName" required data-i18n-placeholder="mcpNamePlaceholder" placeholder="例如: filesystem">
                </div>
                <div class="form-group">
                    <label for="mcpType" data-i18n="mcpType">类型 *</label>
                    <select id="mcpType" required onchange="toggleMcpFields()">
                        <option value="stdio">stdio</option>
                        <option value="sse">sse</option>
                        <option value="http">http</option>
                    </select>
                </div>

                <!-- stdio fields -->
                <div id="stdioFields">
                    <div class="form-group">
                        <label for="mcpCommand" data-i18n="mcpCommand">命令 *</label>
                        <input type="text" id="mcpCommand" data-i18n-placeholder="mcpCommandPlaceholder" placeholder="例如: npx">
                    </div>
                    <div class="form-group">
                        <label for="mcpArgs" data-i18n="mcpArgs">参数 (逗号分隔)</label>
                        <input type="text" id="mcpArgs" data-i18n-placeholder="mcpArgsPlaceholder" placeholder="例如: @modelcontextprotocol/server-filesystem,/path">
                    </div>
                    <div class="form-group">
                        <label data-i18n="mcpEnv">环境变量</label>
                        <div id="mcpEnvVarsList"></div>
                        <button type="button" class="btn btn-secondary btn-small" onclick="addMcpEnvVar()" data-i18n="addVariable">+ 添加变量</button>
                    </div>
                </div>

                <!-- http/sse fields -->
                <div id="httpFields" style="display: none;">
                    <div class="form-group">
                        <label for="mcpUrl" data-i18n="mcpUrl">URL *</label>
                        <input type="text" id="mcpUrl" data-i18n-placeholder="mcpUrlPlaceholder" placeholder="例如: https://api.example.com/mcp">
                    </div>
                    <div class="form-group">
                        <label data-i18n="mcpHeaders">请求头</label>
                        <div id="mcpHeadersList"></div>
                        <button type="button" class="btn btn-secondary btn-small" onclick="addMcpHeader()" data-i18n="addHeader">+ 添加请求头</button>
                    </div>
                </div>

                <div class="form-group">
                    <label for="mcpDescription" data-i18n="description">描述 (可选)</label>
                    <textarea id="mcpDescription" data-i18n-placeholder="mcpDescriptionPlaceholder" placeholder="MCP 服务器的用途描述"></textarea>
                </div>

                <div class="form-actions">
                    <button type="submit" class="btn btn-primary" data-i18n="save">保存</button>
                    <button type="button" class="btn btn-secondary" onclick="closeMcpModal()" data-i18n="cancel">取消</button>
                </div>
            </form>
        </div>
    </div>

    <!-- Add/Edit Env Var Modal -->
    <dialog id="envModal" class="modal-content" aria-labelledby="envModalTitle">
            <div class="modal-header" id="envModalTitle" data-i18n="addEnvVarTitle">添加环境变量</div>
            <form id="envForm" onsubmit="saveEnvVar(event)">
                <div class="form-group">
                    <label for="envLevel" data-i18n="envLevel">级别 *</label>
                    <select id="envLevel" required>
                        <option value="user" data-i18n="userLevel">用户级别 (所有项目)</option>
                        <option value="project" data-i18n="projectLevel">项目级别 (仅当前项目)</option>
                    </select>
                </div>
                <div class="form-group">
                    <label for="envModalKey" data-i18n="envKey">变量名 *</label>
                    <input type="text" id="envModalKey" required data-i18n-placeholder="envKeyPlaceholder" placeholder="例如: MY_CUSTOM_VAR" pattern="^[A-Z_][A-Z0-9_]*$" oninput="updateEnvValueType()">
                </div>
                <div class="form-group">
                    <label for="envValue" data-i18n="envValue">变量值 *</label>
                    <input type="text" id="envValue" required autocomplete="new-password" spellcheck="false" data-i18n-placeholder="envValuePlaceholder" placeholder="变量值" oninput="updateEnvValueType()">
                </div>
                <p id="envFormError" role="alert"></p>
                <div class="form-actions">
                    <button type="submit" class="btn btn-primary" data-i18n="save">保存</button>
                    <button type="button" class="btn btn-secondary" onclick="closeEnvModal()" data-i18n="cancel">取消</button>
                </div>
            </form>
    </dialog>

    <style>
        #envModal { max-width: 540px; }
        #envFormError, #envLoadError { color: var(--danger); overflow-wrap: anywhere; }
        #envTab .controls { display: flex; }

        .env-container {
            display: grid;
            grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
            gap: 15px;
            padding: 10px 0;
        }

        .env-section {
            background: var(--card-bg);
            border-radius: 10px;
            padding: 20px;
            box-shadow: 0 2px 8px var(--card-shadow);
            transition: box-shadow 0.3s ease;
        }

        .env-section:hover {
            box-shadow: 0 4px 16px var(--card-shadow-hover);
        }

        .env-section-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            flex-wrap: wrap;
            gap: 10px;
            margin-bottom: 15px;
            padding-bottom: 10px;
            border-bottom: 1px solid var(--border-color);
        }

        .env-section-title {
            font-size: 1.2rem;
            font-weight: 600;
            color: var(--text-primary);
        }

        .env-section-path {
            font-size: 0.85rem;
            color: var(--text-tertiary);
            overflow-wrap: anywhere;
            margin-top: 5px;
        }

        .env-section-body {
            margin-top: 15px;
        }

        .env-section-title {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
        }

        .env-section-title h3 {
            margin: 0;
            font-size: 1.1rem;
            font-weight: 600;
            color: var(--text-primary);
            word-break: break-all;
            white-space: normal;
        }

        .env-badge-effect {
            background: var(--tint);
            color: var(--accent);
        }

        .env-badge-overridden {
            background: var(--warning-bg);
            color: var(--warning);
        }

        .env-badge {
            display: inline-block;
            padding: 3px 8px;
            border-radius: 4px;
            font-size: 0.75rem;
            font-weight: 500;
            max-width: 100%;
        }

        .env-badge-project {
            background: #e3f2fd;
            color: #1976d2;
        }

        .env-badge-user {
            background: #f3e5f5;
            color: #7b1fa2;
        }

        [data-theme="dark"] .env-badge-project {
            background: #1565c0;
            color: #e3f2fd;
        }

        [data-theme="dark"] .env-badge-user {
            background: #6a1b9a;
            color: #f3e5f5;
        }

        .env-actions {
            display: flex;
            gap: 8px;
        }

        .env-list {
            display: flex;
            flex-direction: column;
            gap: 10px;
        }

        .env-item {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 10px;
            background: var(--input-bg);
            border-radius: 6px;
            border: 1px solid var(--border-color);
        }

        .env-item-info {
            flex: 1;
            min-width: 0;
        }

        .env-item-key {
            font-weight: 600;
            color: var(--text-primary);
            font-size: 0.95rem;
        }

        .env-item-value {
            color: var(--text-secondary);
            font-size: 0.9rem;
            margin-top: 3px;
            word-break: break-all;
        }

        .env-item-actions {
            display: flex;
            gap: 8px;
        }

        .btn-small {
            padding: 5px 10px;
            font-size: 0.85rem;
        }

        .empty-env {
            text-align: center;
            padding: 30px;
            color: var(--text-tertiary);
        }
    </style>

    <script>
        // i18n translations
        const translations = {
            zh: {
                project: "当前项目",
                copy: "复制启动命令",
                copied: "已复制启动命令",
                copyUse: "复制切换命令",
                copiedUse: "已复制切换命令",
                launch: "在项目终端运行",
                moreAgents: "+ 更多工具",
                launcherGroup: "通过 AIS 启动",
                launcherHint: "绑定后，需在项目终端运行 {command} 才能使用此账号。密钥仅在启动时传给子进程。",
                launcherBound: "当前项目已绑定此账号。保存后，下次运行 {command} 时生效。",
                launchAfterBinding: "绑定后启动",
                enterSecret: "请输入密钥",
                requiredModelPlaceholder: "服务商提供的模型 ID",
                modelRequired: "请填写模型名称。",
                typeLocked: "编辑时不能更改工具类型。请新增账号。",
                confirmDeleteLauncher: "删除账号「{name}」？绑定此账号的项目需要重新选择账号。",
                choose: "选择账号",
                addShort: "添加账号",
                missingAccount: "原账号已失效，请重新选择",
                unbound: "未设置账号",
                resetFilters: "清除筛选",
                checkHint: "只检查主机连通性，不验证密钥",
                check: "测连接",
                checking: "检测中…",
                available: "可连接",
                unavailable: "未连接",
                unstable: "不稳定",
                use: "使用此账号",
                reapply: "重新应用",
                current: "当前项目",
                legacyChat: "旧版 chat 将按 Responses 应用，请确认服务支持。",
                auth: "认证方式",
                modelGroups: "模型组",
                emailLabel: "邮箱",
                notes: "描述",
                applied: "已应用",
                savedOnly: "已保存，但应用失败",
                applyFailed: "切换失败",
                keepKey: "留空保留原密钥",
                activeGroup: "已启用",
                ccrRequired: "请填写 CCR 提供商和三个模型。",
                duplicateGroup: "模型组名称重复。",
                nameRequired: "请填写账号名称。",
                keyRequired: "请填写密钥。",
                duplicate: "账号已存在，请换个名称或编辑原账号。",
                exportWarning: "导出的文件含明文密钥，请妥善保管。继续导出吗？",
                grid: "网格视图",
                list: "列表视图",
                reload: "刷新项目和账号",
                wire: "Responses 认证",
                responses: "自动注入密钥",
                customKey: "自定义环境变量名",
                envName: "密钥环境变量名",
                codexHint: "仅填域名会自动补 /v1。使用 ais codex 启动，密钥只注入子进程。",
                saveUse: "保存并使用",
                envShort: '环境变量',
                invalidUrl: '请检查服务地址',
                title: 'AIS 账号管理器',
                subtitle: '管理你的 AI 账号配置',
                themeLabel: '深色',
                searchPlaceholder: '搜索账号、#ID、工具、模型或地址…',
                allTypes: '所有类型',
                addAccount: '+ 添加账号',
                exportAll: '导出全部',
                import: '导入',
                noAccounts: '还没有账号',
                getStarted: '添加后选择「保存并使用」，即可为当前项目配置对应工具。',
                addAccountTitle: '添加账号',
                editAccountTitle: '编辑账号',
                accountName: '账号名称 *',
                accountNamePlaceholder: '例如 work',
                type: '类型 *',
                other: '其他',
                apiKey: 'API Key *',
                apiKeyPlaceholder: 'sk-…',
                apiUrl: 'Base URL（可选）',
                apiUrlPlaceholder: 'https://api.anthropic.com',
                email: '邮箱 (可选)',
                emailPlaceholder: 'user@example.com',
                description: '描述 (可选)',
                descriptionPlaceholder: '用于生产环境的主账号',
                advancedSettings: '高级配置与备注',
                customEnv: '自定义环境变量',
                addVariable: '+ 添加变量',
                modelConfig: '模型配置',
                simpleModel: '模型',
                simpleModelPlaceholder: '留空使用工具默认模型',
                addModelGroup: '+ 添加模型组',
                modelGroupName: '模型组名称',
                setActive: '设为激活',
                provider: '提供商预设',
                customProvider: '自定义',
                groupSpecialParams: '特殊参数 Special params (KEY=VALUE)',
                addGroupParam: '+ 添加参数',
                presetAppliedHint: '💡 已套用 {name} 预设,所有字段均可修改 — 只需填写 API Key',
                defaultModel: 'DEFAULT_MODEL (基础模型，其他未设置时使用)',
                defaultModelPlaceholder: 'claude-sonnet-4-5-20250929',
                save: '保存',
                cancel: '取消',
                edit: '编辑',
                delete: '删除',
                apiKeyLabel: 'API Key',
                customEnvVars: '自定义环境变量',
                modelConfigLabel: '模型配置',
                stale: '待重新应用',
                stillStale: '项目配置仍与账号不一致，请运行 ais doctor 检查。',
                boundHint: '当前项目已绑定此账号。建议选择「保存并使用」同步更新项目配置，也可按回车。',
                saveOnly: '仅保存',
                savedCurrent: '已保存，当前项目无需重新应用。',
                savedStale: '已保存。请在当前项目中重新应用后再启动工具。',
                confirmDelete: '删除账号「{name}」？已生成的项目文件和其中的密钥仍会保留。',
                importTitle: '导入账号',
                importPreview: '共 {count} 个账号，其中 {matches} 个与本地账号同名。',
                existing: '同名',
                overwriteHint: '覆盖同名账号及其密钥（默认跳过）',
                confirmImport: '确认导入',
                invalidImport: '请选择包含账号的 AIS 导出 JSON 文件。',
                loadFailed: '加载账号失败',
                saveFailed: '保存账号失败',
                saveSuccess: '已保存。选择「使用此账号」即可应用到当前项目。',
                deleteFailed: '删除账号失败',
                deleteSuccess: '删除成功',
                exportSuccess: '导出成功',
                exportFailed: '导出失败',
                importSuccess: '导入成功',
                importFailed: '导入失败',
                importMessage: '已导入 {imported} 个账号，跳过 {skipped} 个现有账号',
                // MCP related
                accountsTab: '账号管理',
                mcpTab: 'MCP 服务器',
                searchMcpPlaceholder: '搜索 MCP 服务器...',
                addMcpServer: '+ 添加 MCP 服务器',
                syncMcp: '同步配置',
                noMcpServers: '还没有 MCP 服务器',
                getMcpStarted: '开始添加你的第一个 MCP 服务器吧',
                addMcpServerTitle: '添加 MCP 服务器',
                editMcpServerTitle: '编辑 MCP 服务器',
                mcpName: '服务器名称 *',
                mcpNamePlaceholder: '例如: filesystem',
                mcpType: '类型 *',
                mcpCommand: '命令 *',
                mcpCommandPlaceholder: '例如: npx',
                mcpArgs: '参数 (逗号分隔)',
                mcpArgsPlaceholder: '例如: @modelcontextprotocol/server-filesystem,/path',
                mcpEnv: '环境变量',
                mcpUrl: 'URL *',
                mcpUrlPlaceholder: '例如: https://api.example.com/mcp',
                mcpHeaders: '请求头',
                addHeader: '+ 添加请求头',
                mcpDescriptionPlaceholder: 'MCP 服务器的用途描述',
                mcpEnabled: '已启用',
                mcpDisabled: '未启用',
                enableMcp: '启用',
                disableMcp: '禁用',
                testMcp: '测试连接',
                mcpTestSuccess: 'MCP 服务器连接成功',
                mcpTestFailed: 'MCP 服务器连接失败',
                mcpSaveSuccess: 'MCP 服务器已保存。点击切换或重新应用以更新项目配置。',
                mcpSaveFailed: 'MCP 服务器保存失败',
                mcpDeleteSuccess: 'MCP 服务器删除成功',
                mcpDeleteFailed: 'MCP 服务器删除失败',
                mcpSyncSuccess: 'MCP 配置同步成功',
                mcpSyncFailed: 'MCP 配置同步失败',
                confirmDeleteMcp: '确定要删除 MCP 服务器',
                noResults: '没有找到匹配的结果',
                tryDifferentSearch: '尝试使用不同的搜索条件或筛选器',
                // Env related
                envTab: '环境变量',
                allLevels: '所有级别',
                projectLevel: '项目级别',
                userLevel: '用户级别',
                addEnvVar: '+ 添加环境变量',
                noEnvVars: '还没有环境变量',
                getEnvStarted: '开始添加你的第一个环境变量吧',
                addEnvVarTitle: '添加环境变量',
                editEnvVarTitle: '编辑环境变量',
                envLevel: '级别 *',
                envKey: '变量名 *',
                envKeyPlaceholder: '例如: MY_CUSTOM_VAR',
                envValue: '变量值 *',
                envValuePlaceholder: '变量值',
                envSaveSuccess: '环境变量已保存。',
                envLoadFailed: '读取环境变量失败',
                envEmpty: '（空值）',
                envOverriddenByEmpty: '被项目级空值覆盖',
                envSaveFailed: '环境变量保存失败',
                envDeleteSuccess: '环境变量删除成功',
                envDeleteFailed: '环境变量删除失败',
                confirmDeleteEnv: '确定要删除环境变量',
                projectEnvConfig: '项目环境变量',
                userEnvConfig: '用户环境变量',
                // Display labels (without *)
                envValueLabel: '变量值',
                envInEffect: '生效中',
                envOverridden: '被项目级覆盖',
                envLevelLabel: '级别'
            },
            en: {
                project: "Project",
                copy: "Copy launch command",
                copied: "Launch command copied",
                copyUse: "Copy switch command",
                copiedUse: "Switch command copied",
                launch: "Run in the project terminal",
                moreAgents: "+ More tools",
                launcherGroup: "Launch with AIS",
                launcherHint: "After binding, run {command} in the project terminal to use this account. Only the launched process receives the key.",
                launcherBound: "This project uses this account. Saved changes take effect the next time you run {command}.",
                launchAfterBinding: "After binding",
                enterSecret: "Enter your key",
                requiredModelPlaceholder: "Model ID from your provider",
                modelRequired: "Enter a model name.",
                typeLocked: "Create a new account to use a different tool.",
                confirmDeleteLauncher: "Delete “{name}”? Projects using this account will need a new selection.",
                choose: "Choose account",
                addShort: "Add account",
                missingAccount: "Previous account missing",
                unbound: "No account selected",
                resetFilters: "Clear filters",
                checkHint: "Checks host reachability only, not the API key",
                check: "Test host",
                checking: "Testing…",
                available: "Reachable",
                unavailable: "Unreachable",
                unstable: "Unstable",
                use: "Use here",
                reapply: "Reapply",
                current: "In use",
                legacyChat: "Legacy chat will use Responses. Check provider support.",
                auth: 'Auth',
                modelGroups: 'Groups',
                emailLabel: "Email",
                notes: "Notes",
                applied: "Applied",
                savedOnly: "Saved, but could not apply",
                applyFailed: "Switch failed",
                keepKey: "Leave blank to keep the current key",
                activeGroup: "Active",
                ccrRequired: "Enter the CCR provider and all three models.",
                duplicateGroup: "Duplicate model group name.",
                nameRequired: "Enter an account name.",
                keyRequired: "Enter an API key.",
                duplicate: "Name already exists. Edit that account or use another name.",
                exportWarning: "The exported file contains plaintext keys. Continue?",
                grid: "Grid view",
                list: "List view",
                reload: "Refresh project and accounts",
                wire: "Responses authentication",
                responses: "Automatic API key injection",
                customKey: "Custom environment variable name",
                envName: "API key environment variable",
                codexHint: "A bare host gets /v1. Run ais codex to inject the key into the child process.",
                saveUse: "Save and use",
                envShort: 'Env vars',
                invalidUrl: 'Check service URL',
                title: 'AIS Account Manager',
                subtitle: 'Manage your AI account configurations',
                themeLabel: 'Dark',
                searchPlaceholder: 'Search name, #ID, tool, model or URL…',
                allTypes: 'All Types',
                addAccount: '+ Add Account',
                exportAll: 'Export All',
                import: 'Import',
                noAccounts: 'No accounts yet',
                getStarted: 'Select Save and use to set up a tool in this project.',
                addAccountTitle: 'Add Account',
                editAccountTitle: 'Edit Account',
                accountName: 'Account Name *',
                accountNamePlaceholder: 'e.g. work',
                type: 'Type *',
                other: 'Other',
                apiKey: 'API Key *',
                apiKeyPlaceholder: 'sk-…',
                apiUrl: 'Base URL (optional)',
                apiUrlPlaceholder: 'https://api.anthropic.com',
                email: 'Email (optional)',
                emailPlaceholder: 'user@example.com',
                description: 'Description (optional)',
                descriptionPlaceholder: 'Main account for production environment',
                advancedSettings: 'Advanced settings and notes',
                customEnv: 'Custom Environment Variables',
                addVariable: '+ Add Variable',
                modelConfig: 'Model Configuration',
                simpleModel: 'Model',
                simpleModelPlaceholder: 'Default model if blank',
                addModelGroup: '+ Add Model Group',
                modelGroupName: 'Model Group Name',
                setActive: 'Set Active',
                provider: 'Provider',
                customProvider: 'Custom',
                groupSpecialParams: 'Special params (KEY=VALUE)',
                addGroupParam: '+ Add param',
                presetAppliedHint: '💡 Applied {name} preset — all fields are editable, just fill in the API Key',
                defaultModel: 'DEFAULT_MODEL (base model, used if others are not set)',
                defaultModelPlaceholder: 'claude-sonnet-4-5-20250929',
                save: 'Save',
                cancel: 'Cancel',
                edit: 'Edit',
                delete: 'Delete',
                apiKeyLabel: 'API Key',
                customEnvVars: 'Custom Env Vars',
                modelConfigLabel: 'Model Config',
                stale: 'Needs reapplying',
                stillStale: 'The project still differs from this account. Run ais doctor to check.',
                boundHint: 'This project uses this account. Choose Save and use or press Enter to update the project as well.',
                saveOnly: 'Save only',
                savedCurrent: 'Saved. No need to reapply in this project.',
                savedStale: 'Saved. Reapply in this project before launching the tool.',
                confirmDelete: 'Delete “{name}”? Generated project files and any keys in them will remain.',
                importTitle: 'Import accounts',
                importPreview: 'Accounts in file · {count}. Matching local names · {matches}.',
                existing: 'Existing',
                overwriteHint: 'Replace matching accounts and their keys (skipped by default)',
                confirmImport: 'Import accounts',
                invalidImport: 'Select a JSON file exported by AIS containing at least one account.',
                loadFailed: 'Failed to load accounts',
                saveFailed: 'Failed to save account',
                saveSuccess: 'Saved. Choose “Use here” to apply it to this project.',
                deleteFailed: 'Failed to delete account',
                deleteSuccess: 'Account deleted successfully',
                exportSuccess: 'Accounts exported successfully',
                exportFailed: 'Failed to export accounts',
                importSuccess: 'Import successful',
                importFailed: 'Failed to import accounts',
                importMessage: 'Imported {imported} accounts, skipped {skipped} existing accounts',
                // MCP related
                accountsTab: 'Accounts',
                mcpTab: 'MCP Servers',
                searchMcpPlaceholder: 'Search MCP servers...',
                addMcpServer: '+ Add MCP Server',
                syncMcp: 'Sync Config',
                noMcpServers: 'No MCP servers yet',
                getMcpStarted: 'Get started by adding your first MCP server',
                addMcpServerTitle: 'Add MCP Server',
                editMcpServerTitle: 'Edit MCP Server',
                mcpName: 'Server Name *',
                mcpNamePlaceholder: 'e.g., filesystem',
                mcpType: 'Type *',
                mcpCommand: 'Command *',
                mcpCommandPlaceholder: 'e.g., npx',
                mcpArgs: 'Arguments (comma-separated)',
                mcpArgsPlaceholder: 'e.g., @modelcontextprotocol/server-filesystem,/path',
                mcpEnv: 'Environment Variables',
                mcpUrl: 'URL *',
                mcpUrlPlaceholder: 'e.g., https://api.example.com/mcp',
                mcpHeaders: 'Headers',
                addHeader: '+ Add Header',
                mcpDescriptionPlaceholder: 'Description of the MCP server',
                mcpEnabled: 'Enabled',
                mcpDisabled: 'Disabled',
                enableMcp: 'Enable',
                disableMcp: 'Disable',
                testMcp: 'Test Connection',
                mcpTestSuccess: 'MCP server connection successful',
                mcpTestFailed: 'MCP server connection failed',
                mcpSaveSuccess: 'MCP server saved successfully',
                mcpSaveFailed: 'Failed to save MCP server',
                mcpDeleteSuccess: 'MCP server deleted successfully',
                mcpDeleteFailed: 'Failed to delete MCP server',
                mcpSyncSuccess: 'MCP configuration synced successfully',
                mcpSyncFailed: 'Failed to sync MCP configuration',
                confirmDeleteMcp: 'Are you sure you want to delete MCP server',
                noResults: 'No matching results found',
                tryDifferentSearch: 'Try using different search terms or filters',
                // Env related
                envTab: 'Environment Variables',
                allLevels: 'All Levels',
                projectLevel: 'Project Level',
                userLevel: 'User Level',
                addEnvVar: '+ Add Environment Variable',
                noEnvVars: 'No environment variables yet',
                getEnvStarted: 'Get started by adding your first environment variable',
                addEnvVarTitle: 'Add Environment Variable',
                editEnvVarTitle: 'Edit Environment Variable',
                envLevel: 'Level *',
                envKey: 'Variable Name *',
                envKeyPlaceholder: 'e.g., MY_CUSTOM_VAR',
                envValue: 'Variable Value *',
                envValuePlaceholder: 'Variable value',
                envSaveSuccess: 'Environment variable saved successfully',
                envLoadFailed: 'Failed to load environment variables',
                envEmpty: '(empty)',
                envOverriddenByEmpty: 'Overridden by an empty project value',
                envSaveFailed: 'Failed to save environment variable',
                envDeleteSuccess: 'Environment variable deleted successfully',
                envDeleteFailed: 'Failed to delete environment variable',
                confirmDeleteEnv: 'Are you sure you want to delete environment variable',
                projectEnvConfig: 'Project Environment Variables',
                userEnvConfig: 'User Environment Variables',
                // Display labels (without *)
                envValueLabel: 'Variable Value',
                envInEffect: 'In effect',
                envOverridden: 'Overridden by project',
                envLevelLabel: 'Level'
            }
        };

        let currentLang = localStorage.getItem('ais-lang') || 'zh';
        let currentTheme = localStorage.getItem('ais-theme') || 'auto';
        let currentView = localStorage.getItem('ais-view') || 'grid';
        let currentMcpView = localStorage.getItem('ais-mcp-view') || 'grid';
        let accounts = {};
        let editingAccount = null;
        let envVarCount = 0;
        let modelGroupCount = 0;
        // Safe DOM helper: create an element without innerHTML (XSS-safe).
        // attrs: { className, type, value, placeholder, style, id, onClick (fn), ... }
        // children: string | Node | Array of either
        function el(tag, attrs, children) {
            const node = document.createElement(tag);
            (attrs && Object.entries(attrs) || []).forEach(([k, v]) => {
                if (v == null) return;
                if (k === 'className') node.className = v;
                else if (k === 'style') node.style.cssText = v;
                else if (/^on[A-Z]/.test(k) && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
                else node.setAttribute(k, v);
            });
            (Array.isArray(children) ? children : [children]).forEach(c => {
                if (c == null) return;
                node.append(c);
            });
            return node;
        }
        const MODEL_KEY_NAMES = ['DEFAULT_MODEL','ANTHROPIC_DEFAULT_OPUS_MODEL','ANTHROPIC_DEFAULT_SONNET_MODEL','ANTHROPIC_DEFAULT_HAIKU_MODEL','CLAUDE_CODE_SUBAGENT_MODEL','ANTHROPIC_MODEL'];
        const MODEL_GROUP_FIELDS = [
            ['groupDefaultModel', 'defaultModel', 'DEFAULT_MODEL', null],
            ['groupOpusModel', null, 'ANTHROPIC_DEFAULT_OPUS_MODEL', 'claude-opus-4-20250514'],
            ['groupSonnetModel', null, 'ANTHROPIC_DEFAULT_SONNET_MODEL', 'claude-sonnet-4-5-20250929'],
            ['groupHaikuModel', null, 'ANTHROPIC_DEFAULT_HAIKU_MODEL', 'claude-3-5-haiku-20241022'],
            ['groupSubagentModel', null, 'CLAUDE_CODE_SUBAGENT_MODEL', 'claude-sonnet-4-5-20250929'],
            ['groupAnthropicModel', null, 'ANTHROPIC_MODEL', 'claude-sonnet-4-5-20250929'],
        ];

        function buildModelGroupItem(groupId, groupName, cfg, isActive, displayLabel) {
            const headerLabel = displayLabel || groupName;
            const fieldsDiv = el('div', { className: 'model-group-fields' });
            MODEL_GROUP_FIELDS.forEach(([idSuffix, i18nKey, key, ph]) => {
                const label = i18nKey ? t(i18nKey) : key;
                const phVal = ph || (i18nKey ? t('defaultModelPlaceholder') : '');
                fieldsDiv.appendChild(el('div', {}, [
                    el('label', {}, [label]),
                    el('input', { type: 'text', id: idSuffix + groupId, value: cfg[key] || '', placeholder: phVal }),
                ]));
            });
            // Special params (group-level env) section
            fieldsDiv.appendChild(el('div', { className: 'group-env-section', style: 'margin-top:8px;border-top:1px dashed #ccc;padding-top:8px;' }, [
                el('label', { style: 'font-size:12px;' }, [t('groupSpecialParams')]),
                el('div', { id: 'groupEnvList' + groupId }),
                el('button', { type: 'button', className: 'btn btn-secondary btn-small', onClick: () => addGroupEnvVarUI(groupId) }, [t('addGroupParam')]),
            ]));

            const body = el('div', { className: 'model-group-body' }, [fieldsDiv]);

            return el('div', { className: 'model-group-item', id: 'modelGroup' + groupId }, [
                el('input', { type: 'hidden', id: 'groupName' + groupId, value: groupName }),
                el('div', { className: 'model-group-header' }, [
                    el('button', { type: 'button', className: 'model-group-name', onClick: () => byId('modelGroup' + groupId).classList.toggle('expanded') }, [
                        el('span', { className: 'mg-chevron' }, ['▶']),
                        document.createTextNode(headerLabel + ' '),
                        el('span', { className: 'active-badge', id: 'activeBadge' + groupId, style: 'display:' + (isActive ? 'inline-block' : 'none') }, [t('activeGroup')]),
                    ]),
                    el('div', { className: 'model-group-actions' }, [
                        el('button', { type: 'button', id: 'setActiveBtn' + groupId, className: 'btn btn-secondary btn-small', style: isActive ? 'display:none;' : '', onClick: (e) => { e.stopPropagation(); setActiveModelGroup(groupId); } }, [t('setActive')]),
                        el('button', { type: 'button', className: 'btn btn-danger btn-small', onClick: (e) => { e.stopPropagation(); removeModelGroupUI(groupId); } }, ['×']),
                    ]),
                ]),
                body,
            ]);
        }
        let activeModelGroup = null;

        // MCP related variables
        let mcpServers = {};
        let enabledMcpServers = [];
        let editingMcpServer = null;
        let mcpEnvVarCount = 0;
        let mcpHeaderCount = 0;

        // Tab switching function
        function switchTab(tabName) {
            // Hide all tabs
            document.querySelectorAll('.tab-content').forEach(tab => {
                tab.classList.remove('active');
            });
            document.querySelectorAll('.tab-btn').forEach(btn => {
                btn.classList.remove('active');
            });

            // Show selected tab
            if (tabName === 'accounts') {
                document.getElementById('accountsTab').classList.add('active');
                document.getElementById('accountsTabBtn').classList.add('active');
                loadAccounts();
            } else if (tabName === 'mcp') {
                document.getElementById('mcpTab').classList.add('active');
                document.getElementById('mcpTabBtn').classList.add('active');
                loadMcpServers();
            } else if (tabName === 'env') {
                document.getElementById('envTab').classList.add('active');
                document.getElementById('envTabBtn').classList.add('active');
                loadEnvVars();
            }
        }

        // Setup tab button event listeners after DOM is loaded
        document.addEventListener('DOMContentLoaded', function() {
            document.getElementById('accountsTabBtn').addEventListener('click', function() {
                switchTab('accounts');
            });
            document.getElementById('mcpTabBtn').addEventListener('click', function() {
                switchTab('mcp');
            });
            document.getElementById('envTabBtn').addEventListener('click', function() {
                switchTab('env');
            });
            // Preload provider presets so the dropdown is populated for Add and Edit
            loadProviderPresets();
        });

        // Initialize theme
        function initTheme() {
            const themeCheckbox = document.getElementById('themeToggle');

            if (currentTheme === 'auto') {
                const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
                document.documentElement.setAttribute('data-theme', prefersDark ? 'dark' : 'light');
                themeCheckbox.checked = prefersDark;
            } else {
                document.documentElement.setAttribute('data-theme', currentTheme);
                themeCheckbox.checked = currentTheme === 'dark';
            }
        }

        function toggleTheme() {
            const themeCheckbox = document.getElementById('themeToggle');
            const newTheme = themeCheckbox.checked ? 'dark' : 'light';
            currentTheme = newTheme;
            document.documentElement.setAttribute('data-theme', newTheme);
            localStorage.setItem('ais-theme', newTheme);
        }

        // i18n functions
        function t(key, params = {}) {
            let text = translations[currentLang][key] || key;
            Object.keys(params).forEach(param => {
                text = text.replace('{' + param + '}', () => params[param]);
            });
            return text;
        }

        function updateLanguage() {
            document.querySelectorAll('[data-i18n]').forEach(el => {
                const key = el.getAttribute('data-i18n');
                el.textContent = t(key);
            });

            document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
                const key = el.getAttribute('data-i18n-placeholder');
                el.placeholder = t(key);
            });

            document.documentElement.lang = currentLang === 'zh' ? 'zh-CN' : 'en';
            document.title = t('title');
            initAgentOptions();
            for (const [id, key] of Object.entries({
                themeToggle: 'themeLabel', gridViewBtn: 'grid', listViewBtn: 'list',
                searchInput: 'searchPlaceholder', typeFilter: 'allTypes', refresh: 'reload', addAgent: 'moreAgents'
            })) {
                const node = document.getElementById(id);
                node.setAttribute('aria-label', t(key));
                node.title = t(key);
            }
            // Update language toggle button
            const langBtn = document.getElementById('langToggle');
            langBtn.textContent = currentLang === 'zh' ? 'English' : '中文';

            // Re-render accounts to update labels
            renderAccounts({ updateProject: true });
            if (document.getElementById('envTab').classList.contains('active')) renderEnvVars();
        }

        function toggleLanguage() {
            currentLang = currentLang === 'zh' ? 'en' : 'zh';
            localStorage.setItem('ais-lang', currentLang);
            updateLanguage();
        }

        function switchView(view) {
            currentView = view;
            localStorage.setItem('ais-view', view);

            // Update button states
            document.getElementById('gridViewBtn').classList.toggle('active', view === 'grid');
            document.getElementById('listViewBtn').classList.toggle('active', view === 'list');

            // Update container class
            const container = document.getElementById('accountsContainer');
            if (view === 'list') {
                container.classList.remove('accounts-grid');
                container.classList.add('accounts-list');
            } else {
                container.classList.remove('accounts-list');
                container.classList.add('accounts-grid');
            }

            renderAccounts();
        }

        function switchMcpView(view) {
            currentMcpView = view;
            localStorage.setItem('ais-mcp-view', view);

            // Update button states
            document.getElementById('mcpGridViewBtn').classList.toggle('active', view === 'grid');
            document.getElementById('mcpListViewBtn').classList.toggle('active', view === 'list');

            // Update container class
            const container = document.getElementById('mcpServersContainer');
            if (view === 'list') {
                container.classList.remove('accounts-grid');
                container.classList.add('accounts-list');
            } else {
                container.classList.remove('accounts-list');
                container.classList.add('accounts-grid');
            }

            renderMcpServers();
        }

        const agentMetadata = ${JSON.stringify(require('./agents').publicAgents()).replace(/</g, '\\u003c')};
        ${fs.readFileSync(path.join(__dirname, 'ui', 'accounts.js'), 'utf8')}

        // Initialize
        initTheme();
        updateLanguage();

        // Initialize view preferences
        function initViews() {
            // Initialize accounts view
            const accountsContainer = document.getElementById('accountsContainer');
            if (currentView === 'list') {
                accountsContainer.classList.remove('accounts-grid');
                accountsContainer.classList.add('accounts-list');
                document.getElementById('gridViewBtn').classList.remove('active');
                document.getElementById('listViewBtn').classList.add('active');
            }

            // Initialize MCP view
            const mcpContainer = document.getElementById('mcpServersContainer');
            if (currentMcpView === 'list') {
                mcpContainer.classList.remove('accounts-grid');
                mcpContainer.classList.add('accounts-list');
                document.getElementById('mcpGridViewBtn').classList.remove('active');
                document.getElementById('mcpListViewBtn').classList.add('active');
            }
        }

        initViews();

        function showToast(message, type = 'success') {
            const toast = document.createElement('div');
            toast.className = \`toast \${type}\`;
            toast.setAttribute('role', type === 'error' ? 'alert' : 'status');
            toast.textContent = message;
            document.querySelector('.toast')?.remove();
            document.body.appendChild(toast);

            setTimeout(() => {
                toast.remove();
            }, 3000);
        }

        // Environment Variables Functions
        let envData = null;
        let envRevision = 0;

        function sensitiveEnv(key, value) {
            return /key|token|secret|password|credential|auth|cookie|header|passwd|bearer/i.test(key) ||
                /:\\/\\/[^/\\s]*@/.test(value);
        }

        function maskEnvValue(key, value) {
            return sensitiveEnv(key, value) ? '******' : value;
        }

        async function loadEnvVars() {
            const revision = ++envRevision;
            byId('envLoadError').textContent = '';
            try {
                // Filtering is local. Both scopes are needed to determine overrides.
                const next = await requestJson('/api/env?level=all');
                if (revision !== envRevision) return;
                envData = next;
            } catch (error) {
                if (revision !== envRevision) return;
                envData = null;
                byId('envLoadError').textContent = t('envLoadFailed') + ' · ' + error.message;
            }
            renderEnvVars();
        }

        function renderEnvVars() {
            const container = document.getElementById('envContainer');
            const emptyState = document.getElementById('envEmptyState');
            const filter = document.getElementById('envLevelFilter');
            const levelFilter = filter ? filter.value : 'all';
            if (!envData) {
                container.replaceChildren();
                emptyState.classList.add('hidden');
                return;
            }

            let allEnvVars = [];
            const projectKeys = new Set(Object.keys((envData.project && envData.project.env) || {}));

            // Collect environment variables based on filter
            if (levelFilter === 'all' || levelFilter === 'project') {
                if (envData.project && envData.project.env) {
                    Object.entries(envData.project.env).forEach(([key, value]) => {
                        allEnvVars.push({ key, value, level: 'project', configPath: envData.project.configPath, overridden: false });
                    });
                }
            }

            if (levelFilter === 'all' || levelFilter === 'user') {
                if (envData.user && envData.user.env) {
                    Object.entries(envData.user.env).forEach(([key, value]) => {
                        allEnvVars.push({ key, value, level: 'user', configPath: envData.user.configPath, overridden: projectKeys.has(key) });
                    });
                }
            }

            // Show empty state if no variables
            if (allEnvVars.length === 0) {
                container.innerHTML = '';
                emptyState.classList.remove('hidden');
                return;
            }

            emptyState.classList.add('hidden');

            // Account variables may contain quotes and markup. Keep both the
            // labels and their values out of HTML and inline event handlers.
            container.replaceChildren(...allEnvVars.map(({ key, level, value, configPath, overridden }) =>
                el('div', { className: 'env-section' }, [
                    el('div', { className: 'env-section-header' }, [
                        el('div', { className: 'env-section-title' }, [
                            el('h3', {}, key),
                            el('span', { className: 'env-badge env-badge-' + level }, t(level + 'EnvConfig')),
                            el('span', { className: 'env-badge env-badge-' + (overridden ? 'overridden' : 'effect') },
                                t(!overridden ? 'envInEffect' : envData.project.env[key] === '' ? 'envOverriddenByEmpty' : 'envOverridden'))
                        ]),
                        el('div', { className: 'env-actions' }, [
                            el('button', { className: 'btn btn-small', onClick: () => openEnvModal(key, level) }, t('edit')),
                            el('button', { className: 'btn btn-small btn-danger', onClick: () => deleteEnvVar(key, level) }, t('delete'))
                        ])
                    ]),
                    el('div', { className: 'env-section-body' }, [
                        el('code', { className: 'info-value' }, value === '' ? t('envEmpty') : maskEnvValue(key, value)),
                        el('div', { className: 'env-section-path' }, configPath)
                    ])
                ])
            ));
        }

        function updateEnvValueType() {
            const value = byId('envValue');
            value.type = sensitiveEnv(byId('envModalKey').value, value.value) ? 'password' : 'text';
        }

        function showAddEnvModal() {
            const level = byId('envLevelFilter').value;
            openEnvModal(null, level === 'project' ? 'project' : 'user');
        }

        function openEnvModal(key, level) {
            const editing = key !== null;
            byId('envForm').reset();
            byId('envFormError').textContent = '';
            byId('envModalTitle').textContent = t(editing ? 'editEnvVarTitle' : 'addEnvVarTitle');
            byId('envModalKey').value = key ?? '';
            byId('envModalKey').disabled = editing;
            byId('envLevel').value = level;
            byId('envLevel').disabled = editing;
            byId('envValue').value = editing ? envData[level].env[key] ?? '' : '';
            updateEnvValueType();
            byId('envModal').showModal();
            byId(editing ? 'envValue' : 'envModalKey').focus();
        }

        function closeEnvModal() {
            byId('envModal').close();
        }

        byId('envModal').addEventListener('close', () => byId('envForm').reset());

        async function saveEnvVar(event) {
            event.preventDefault();
            const key = byId('envModalKey').value.trim();
            const value = byId('envValue').value.trim();
            const level = byId('envLevel').value;
            byId('envFormError').textContent = '';
            try {
                await requestJson('/api/env', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ key, value, level })
                });
                closeEnvModal();
                if (byId('envLevelFilter').value !== 'all') byId('envLevelFilter').value = level;
                showToast(t('envSaveSuccess'));
                await loadEnvVars();
            } catch (error) {
                byId('envFormError').textContent = t('envSaveFailed') + ' · ' + error.message;
            }
        }

        async function deleteEnvVar(key, level) {
            if (!confirm(t('confirmDeleteEnv') + ': ' + key + '?')) {
                return;
            }

            try {
                const response = await fetch(\`/api/env/\${encodeURIComponent(key)}?level=\${level}\`, {
                    method: 'DELETE'
                });

                const result = await response.json();

                if (response.ok) {
                    showToast(t('envDeleteSuccess'), 'success');
                    loadEnvVars();
                } else {
                    showToast(t('envDeleteFailed') + ': ' + result.error, 'error');
                }
            } catch (error) {
                showToast(t('envDeleteFailed') + ': ' + error.message, 'error');
            }
        }

        // MCP Functions
        async function loadMcpServers() {
            try {
                const response = await fetch('/api/mcp-servers');
                const data = await response.json();
                mcpServers = data.servers || {};
                enabledMcpServers = data.enabledServers || [];
                renderMcpServers();
            } catch (error) {
                showToast(t('loadFailed'), 'error');
            }
        }

        function renderMcpServers() {
            const container = document.getElementById('mcpServersContainer');
            const emptyState = document.getElementById('mcpEmptyState');
            const searchTerm = document.getElementById('mcpSearchInput').value.toLowerCase();
            const typeFilter = document.getElementById('mcpTypeFilter').value;

            const filteredServers = Object.entries(mcpServers).filter(([name, data]) => {
                const matchesSearch = name.toLowerCase().includes(searchTerm) ||
                       (data.description && data.description.toLowerCase().includes(searchTerm));
                const matchesType = !typeFilter || data.type === typeFilter;
                return matchesSearch && matchesType;
            });

            if (filteredServers.length === 0) {
                container.innerHTML = '';
                // Check if it's truly empty or just filtered
                const hasServers = Object.keys(mcpServers).length > 0;
                const isFiltered = searchTerm || typeFilter;

                if (hasServers && isFiltered) {
                    // Show "no results" message
                    container.innerHTML = \`
                        <div class="empty-state">
                            <h2>\${t('noResults')}</h2>
                            <p>\${t('tryDifferentSearch')}</p>
                        </div>
                    \`;
                    emptyState.classList.add('hidden');
                } else {
                    // Show "no MCP servers" message
                    emptyState.classList.remove('hidden');
                }
                return;
            }

            emptyState.classList.add('hidden');

            if (currentMcpView === 'list') {
                // List view
                container.innerHTML = filteredServers.map(([name, data]) => {
                    const isEnabled = enabledMcpServers.includes(name);
                    const statusClass = isEnabled ? 'available' : 'unknown';
                    const statusText = isEnabled ? t('mcpEnabled') : t('mcpDisabled');

                    return \`
                    <div class="account-list-item">
                        <div class="account-list-left">
                            <div class="account-list-info">
                                <div class="account-list-name">\${name}</div>
                                <div class="account-list-details">
                                    <span class="account-type type-other">\${data.type}</span>
                                    \${data.description ? \`<span>\${data.description}</span>\` : ''}
                                    \${data.command ? \`<span>\${data.command}</span>\` : ''}
                                    \${data.url ? \`<span>\${data.url}</span>\` : ''}
                                </div>
                            </div>
                        </div>
                        <div class="account-list-right">
                            <span class="account-status \${statusClass}" title="\${statusText}"></span>
                            <button class="btn btn-secondary btn-small" onclick="editMcpServer('\${name}')">\${t('edit')}</button>
                            <button class="btn btn-secondary btn-small" onclick="testMcpServer('\${name}')">\${t('testMcp')}</button>
                            \${isEnabled ?
                                \`<button class="btn btn-secondary btn-small" onclick="disableMcpServer('\${name}')">\${t('disableMcp')}</button>\` :
                                \`<button class="btn btn-primary btn-small" onclick="enableMcpServer('\${name}')">\${t('enableMcp')}</button>\`
                            }
                            <button class="btn btn-danger btn-small" onclick="deleteMcpServer('\${name}')">\${t('delete')}</button>
                        </div>
                    </div>
                \`;
                }).join('');
            } else {
                // Grid view (original)
                container.innerHTML = filteredServers.map(([name, data]) => {
                const isEnabled = enabledMcpServers.includes(name);
                const statusClass = isEnabled ? 'available' : 'unknown';
                const statusText = isEnabled ? t('mcpEnabled') : t('mcpDisabled');

                return \`
                <div class="account-card">
                    <div class="account-content">
                        <div class="account-header">
                            <div class="account-name-wrapper">
                                <div class="account-name">\${name}</div>
                                <span class="account-type type-other">\${data.type}</span>
                            </div>
                            <div class="account-status-wrapper">
                                <span class="account-status \${statusClass}" title="\${statusText}"></span>
                            </div>
                        </div>
                        \${data.description ? \`
                        <div class="account-info">
                            <div class="info-label">\${t('description').replace(' (可选)', '').replace(' (optional)', '')}</div>
                            <div class="info-value">\${data.description}</div>
                        </div>
                        \` : ''}
                        \${data.command ? \`
                        <div class="account-info">
                            <div class="info-label">\${t('mcpCommand').replace(' *', '')}</div>
                            <div class="info-value">\${data.command} \${data.args ? data.args.join(' ') : ''}</div>
                        </div>
                        \` : ''}
                        \${data.url ? \`
                        <div class="account-info">
                            <div class="info-label">\${t('mcpUrl').replace(' *', '')}</div>
                            <div class="info-value">\${data.url}</div>
                        </div>
                        \` : ''}
                    </div>
                    <div class="account-actions">
                        <button class="btn btn-secondary btn-small" onclick="editMcpServer('\${name}')">\${t('edit')}</button>
                        <button class="btn btn-secondary btn-small" onclick="testMcpServer('\${name}')">\${t('testMcp')}</button>
                        \${isEnabled ?
                            \`<button class="btn btn-secondary btn-small" onclick="disableMcpServer('\${name}')">\${t('disableMcp')}</button>\` :
                            \`<button class="btn btn-primary btn-small" onclick="enableMcpServer('\${name}')">\${t('enableMcp')}</button>\`
                        }
                        <button class="btn btn-danger btn-small" onclick="deleteMcpServer('\${name}')">\${t('delete')}</button>
                    </div>
                </div>
            \`;
                }).join('');
            }
        }

        function showAddMcpModal() {
            editingMcpServer = null;
            document.getElementById('mcpModalTitle').textContent = t('addMcpServerTitle');
            document.getElementById('mcpForm').reset();
            document.getElementById('mcpName').disabled = false;
            document.getElementById('mcpEnvVarsList').innerHTML = '';
            document.getElementById('mcpHeadersList').innerHTML = '';
            mcpEnvVarCount = 0;
            mcpHeaderCount = 0;
            toggleMcpFields();
            document.getElementById('mcpModal').classList.add('active');
        }

        function editMcpServer(name) {
            editingMcpServer = name;
            const server = mcpServers[name];

            document.getElementById('mcpModalTitle').textContent = t('editMcpServerTitle');
            document.getElementById('mcpName').value = name;
            document.getElementById('mcpName').disabled = true;
            document.getElementById('mcpType').value = server.type || 'stdio';
            document.getElementById('mcpDescription').value = server.description || '';

            // Clear lists
            document.getElementById('mcpEnvVarsList').innerHTML = '';
            document.getElementById('mcpHeadersList').innerHTML = '';
            mcpEnvVarCount = 0;
            mcpHeaderCount = 0;

            toggleMcpFields();

            if (server.type === 'stdio') {
                document.getElementById('mcpCommand').value = server.command || '';
                document.getElementById('mcpArgs').value = server.args ? server.args.join(', ') : '';

                if (server.env) {
                    Object.entries(server.env).forEach(([key, value]) => {
                        addMcpEnvVar(key, value);
                    });
                }
            } else {
                document.getElementById('mcpUrl').value = server.url || '';

                if (server.headers) {
                    Object.entries(server.headers).forEach(([key, value]) => {
                        addMcpHeader(key, value);
                    });
                }
            }

            document.getElementById('mcpModal').classList.add('active');
        }

        function closeMcpModal() {
            document.getElementById('mcpModal').classList.remove('active');
        }

        function toggleMcpFields() {
            const type = document.getElementById('mcpType').value;
            const stdioFields = document.getElementById('stdioFields');
            const httpFields = document.getElementById('httpFields');

            if (type === 'stdio') {
                stdioFields.style.display = 'block';
                httpFields.style.display = 'none';
            } else {
                stdioFields.style.display = 'none';
                httpFields.style.display = 'block';
            }
        }

        function addMcpEnvVar(key = '', value = '') {
            const id = mcpEnvVarCount++;
            const container = document.getElementById('mcpEnvVarsList');
            const div = document.createElement('div');
            div.className = 'env-var-item';
            div.id = \`mcpEnvVar\${id}\`;
            div.innerHTML = \`
                <input type="text" placeholder="KEY" value="\${key}" id="mcpEnvKey\${id}">
                <input type="text" placeholder="VALUE" value="\${value}" id="mcpEnvValue\${id}">
                <button type="button" class="btn btn-danger btn-small" onclick="removeMcpEnvVar(\${id})">×</button>
            \`;
            container.appendChild(div);
        }

        function removeMcpEnvVar(id) {
            document.getElementById(\`mcpEnvVar\${id}\`).remove();
        }

        function addMcpHeader(key = '', value = '') {
            const id = mcpHeaderCount++;
            const container = document.getElementById('mcpHeadersList');
            const div = document.createElement('div');
            div.className = 'env-var-item';
            div.id = \`mcpHeader\${id}\`;
            div.innerHTML = \`
                <input type="text" placeholder="KEY" value="\${key}" id="mcpHeaderKey\${id}">
                <input type="text" placeholder="VALUE" value="\${value}" id="mcpHeaderValue\${id}">
                <button type="button" class="btn btn-danger btn-small" onclick="removeMcpHeader(\${id})">×</button>
            \`;
            container.appendChild(div);
        }

        function removeMcpHeader(id) {
            document.getElementById(\`mcpHeader\${id}\`).remove();
        }

        async function saveMcpServer(event) {
            event.preventDefault();

            const name = document.getElementById('mcpName').value;
            const serverData = {
                type: document.getElementById('mcpType').value,
                description: document.getElementById('mcpDescription').value
            };

            if (serverData.type === 'stdio') {
                serverData.command = document.getElementById('mcpCommand').value;
                const argsStr = document.getElementById('mcpArgs').value;
                serverData.args = argsStr ? argsStr.split(',').map(a => a.trim()) : [];

                serverData.env = {};
                document.getElementById('mcpEnvVarsList').querySelectorAll('.env-var-item').forEach(item => {
                    const key = item.querySelector('[id^="mcpEnvKey"]').value.trim();
                    const value = item.querySelector('[id^="mcpEnvValue"]').value.trim();
                    if (key && value) {
                        serverData.env[key] = value;
                    }
                });

                if (Object.keys(serverData.env).length === 0) {
                    delete serverData.env;
                }
            } else {
                serverData.url = document.getElementById('mcpUrl').value;

                serverData.headers = {};
                document.getElementById('mcpHeadersList').querySelectorAll('.env-var-item').forEach(item => {
                    const key = item.querySelector('[id^="mcpHeaderKey"]').value.trim();
                    const value = item.querySelector('[id^="mcpHeaderValue"]').value.trim();
                    if (key && value) {
                        serverData.headers[key] = value;
                    }
                });

                if (Object.keys(serverData.headers).length === 0) {
                    delete serverData.headers;
                }
            }

            try {
                const url = editingMcpServer
                    ? \`/api/mcp-servers/\${encodeURIComponent(name)}\`
                    : '/api/mcp-servers';
                const method = editingMcpServer ? 'PUT' : 'POST';

                const response = await fetch(url, {
                    method,
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ name, ...serverData })
                });

                const result = await response.json();

                if (response.ok) {
                    showToast(t('mcpSaveSuccess'), 'success');
                    closeMcpModal();
                    await loadMcpServers();
                } else {
                    showToast(result.error || t('mcpSaveFailed'), 'error');
                }
            } catch (error) {
                showToast(t('mcpSaveFailed'), 'error');
            }
        }

        async function deleteMcpServer(name) {
            if (!confirm(\`\${t('confirmDeleteMcp')} "\${name}"?\`)) {
                return;
            }

            try {
                const response = await fetch(\`/api/mcp-servers/\${encodeURIComponent(name)}\`, {
                    method: 'DELETE'
                });

                const result = await response.json();

                if (response.ok) {
                    showToast(t('mcpDeleteSuccess'), 'success');
                    await loadMcpServers();
                } else {
                    showToast(result.error || t('mcpDeleteFailed'), 'error');
                }
            } catch (error) {
                showToast(t('mcpDeleteFailed'), 'error');
            }
        }

        async function testMcpServer(name) {
            try {
                showToast('Testing...', 'success');
                const response = await fetch(\`/api/mcp-servers/\${encodeURIComponent(name)}/test\`, {
                    method: 'POST'
                });

                const result = await response.json();

                if (result.success) {
                    showToast(t('mcpTestSuccess') + (result.message ? ': ' + result.message : ''), 'success');
                } else {
                    showToast(t('mcpTestFailed') + (result.error ? ': ' + result.error : ''), 'error');
                }
            } catch (error) {
                showToast(t('mcpTestFailed') + ': ' + error.message, 'error');
            }
        }

        async function enableMcpServer(name) {
            try {
                const response = await fetch(\`/api/mcp-servers/\${encodeURIComponent(name)}/enable\`, {
                    method: 'POST'
                });

                const result = await response.json();

                if (response.ok) {
                    showToast(t('mcpSaveSuccess'), 'success');
                    await loadMcpServers();
                } else {
                    showToast(result.error || t('mcpSaveFailed'), 'error');
                }
            } catch (error) {
                showToast(t('mcpSaveFailed'), 'error');
            }
        }

        async function disableMcpServer(name) {
            try {
                const response = await fetch(\`/api/mcp-servers/\${encodeURIComponent(name)}/disable\`, {
                    method: 'POST'
                });

                const result = await response.json();

                if (response.ok) {
                    showToast(t('mcpSaveSuccess'), 'success');
                    await loadMcpServers();
                } else {
                    showToast(result.error || t('mcpSaveFailed'), 'error');
                }
            } catch (error) {
                showToast(t('mcpSaveFailed'), 'error');
            }
        }

        async function syncMcpConfig() {
            try {
                showToast('Syncing...', 'success');
                const response = await fetch('/api/mcp-servers/sync', {
                    method: 'POST'
                });

                const result = await response.json();

                if (response.ok) {
                    showToast(t('mcpSyncSuccess'), 'success');
                    await loadMcpServers();
                } else {
                    showToast(result.error || t('mcpSyncFailed'), 'error');
                }
            } catch (error) {
                showToast(t('mcpSyncFailed'), 'error');
            }
        }

        // Event listeners
        document.getElementById('searchInput').addEventListener('input', renderAccounts);
        document.getElementById('mcpSearchInput').addEventListener('input', renderMcpServers);

        // Load accounts on page load
        loadAccounts();
    </script>
</body>
</html>`;
  }
}

module.exports = UIServer;
