// Defer config I/O and interactive dependencies until a command actually runs.
// Help, version, shell pipes and unrelated commands must work independently.
const groups = {
  account: ['addAccount', 'listAccounts', 'useAccount', 'showInfo', 'showStatus',
    'removeAccount', 'showCurrent', 'exportAccount'],
  model: ['listModelGroups', 'addModelGroup', 'useModelGroup', 'removeModelGroup',
    'showModelGroup', 'refreshModelGroups'],
  utility: ['showPaths', 'doctor', 'startUI'],
  mcp: ['addMcpServer', 'listMcpServers', 'showMcpServer', 'updateMcpServer',
    'removeMcpServer', 'enableMcpServer', 'disableMcpServer', 'showEnabledMcpServers',
    'syncMcpConfig', 'testMcpServer'],
  env: ['listEnv', 'addEnv', 'setEnv', 'removeEnv', 'unsetEnv', 'showEnv', 'clearEnv', 'editEnv']
};

for (const [group, commands] of Object.entries(groups)) {
  for (const name of commands) {
    exports[name] = (...args) => require('./' + group)[name](...args);
  }
}
