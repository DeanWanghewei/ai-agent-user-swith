// Project bindings and account management. Inlined into the local Web UI.
let project = null;
let switching = false;
let saving = false;
let presetsRequest;
let authSelected = false;
let loadRevision = 0;
const byId = id => document.getElementById(id);
const launcherAgents = new Map(agentMetadata.map(agent => [agent.type, agent]));
const toolNames = { Codex: 'Codex', Claude: 'Claude Code', Droids: 'Droids' };
const commands = { Codex: 'ais codex', Claude: 'ais cc', Droids: 'droid' };
for (const agent of launcherAgents.values()) {
    toolNames[agent.type] = agent.name;
    commands[agent.type] = 'ais ' + agent.command;
}
const toolFor = type => Object.hasOwn(commands, type) ? type : 'Claude';
const accountPath = name => '/api/accounts/' + encodeURIComponent(name);

function initAgentOptions() {
    for (const id of ['agentTypeOptions', 'agentFilterOptions', 'addAgent']) {
        const list = byId(id);
        list.hidden = !launcherAgents.size;
        if (id !== 'addAgent') list.label = t('launcherGroup');
        if (list.querySelector('[data-agent]')) continue;
        for (const { type, name } of launcherAgents.values()) {
            list.appendChild(el('option', { value: type, 'data-agent': '' }, name));
        }
    }
}

async function requestJson(url, options) {
    const response = await fetch(url, options);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || response.statusText);
    return data;
}

async function loadAccounts() {
    const revision = ++loadRevision;
    try {
        const [nextAccounts, nextProject] = await Promise.all([requestJson('/api/accounts'), requestJson('/api/project')]);
        if (revision !== loadRevision) return;
        accounts = nextAccounts;
        project = nextProject;
        renderAccounts({ updateProject: true });
    } catch (error) {
        if (revision !== loadRevision) return;
        project = null;
        byId('projectPath').textContent = t('loadFailed');
        byId('bindings').replaceChildren();
        byId('accountsContainer').replaceChildren();
        byId('emptyState').classList.add('hidden');
        showToast(t('loadFailed') + ' · ' + error.message, 'error');
    }
}

function bindingFor(name, type) {
    const tool = toolFor(type);
    const active = !!name && project?.activeAccounts[tool] === name;
    return { active, stale: active && project.staleAccounts?.[tool] === name };
}

function applyButton(name, { active, stale }) {
    const label = t(active ? 'reapply' : 'use');
    return el('button', {
        className: 'btn btn-small apply-account ' + (active && !stale ? 'btn-secondary' : 'btn-primary'),
        'aria-label': label + ' · ' + name,
        onClick: event => useAccount(name, false, event.currentTarget), disabled: switching ? '' : null,
    }, label);
}

function copyCommand(command, id = null) {
    const label = t(id ? 'copyUse' : 'copy') + ' · ' + command;
    return el('button', {
        className: id ? 'account-id' : 'command', title: label, 'aria-label': id ? '#' + id + ' · ' + label : label,
        onClick: async () => {
            try {
                await navigator.clipboard.writeText(command);
                showToast(t(id ? 'copiedUse' : 'copied') + ' · ' + command);
            } catch {
                showToast(t('launch') + ' ' + command);
            }
        }
    }, [el('code', {}, id ? '#' + id : command), byId('copyIcon').content.cloneNode(true)]);
}

function renderProject() {
    byId('projectPath').textContent = project.projectRoot;
    const slots = ['Claude', 'Codex'];
    for (const tool of ['Droids', ...launcherAgents.keys()]) {
        if (project.activeAccounts[tool]) slots.push(tool);
    }
    byId('bindings').replaceChildren(...slots.map(tool => {
        const name = project.activeAccounts[tool];
        const active = name && Object.hasOwn(accounts, name) && toolFor(accounts[name].type) === tool;
        const binding = bindingFor(name, tool);
        const hasAccounts = Object.values(accounts).some(a => toolFor(a.type) === tool);
        let action;
        if (active) {
            action = binding.stale ? applyButton(name, binding) : copyCommand(commands[tool]);
        } else {
            action = el('button', {
                className: 'btn btn-secondary btn-small',
                onClick: () => {
                    if (!hasAccounts) return showAddModal(tool);
                    clearFilters();
                    byId('typeFilter').value = tool === 'Claude' ? 'cc' : tool;
                    renderAccounts();
                    byId('accountsContainer').querySelector('.apply-account')?.focus();
                }
            }, t(hasAccounts ? 'choose' : 'addShort'));
        }
        return el('section', { className: 'binding', 'data-account': name }, [
            el('div', {}, [
                el('h2', {}, [
                    toolNames[tool],
                    active && binding.stale ? el('span', { className: 'pending' }, t('stale')) : null
                ]),
                el('p', { className: active ? '' : 'unbound' },
                    active ? name : t(name ? 'missingAccount' : 'unbound'))
            ]),
            action
        ]);
    }));
}

function clearFilters() {
    byId('searchInput').value = '';
    byId('typeFilter').value = '';
}

// Display and search the same endpoint. Old URLs may have contained credentials
// in userinfo, a query string or a fragment.
function displayBaseUrl({ type, apiUrl }) {
    const agent = launcherAgents.get(type);
    if (agent && !agent.baseUrl) return '';
    if (!apiUrl) {
        if (type === 'Codex') return 'https://api.openai.com/v1';
        if (type === 'Claude') return 'https://api.anthropic.com';
        return agent?.baseUrl || '';
    }
    try {
        const url = new URL(apiUrl);
        if (!['http:', 'https:'].includes(url.protocol)) return t('invalidUrl');
        const path = url.pathname.replace(/\/+$/, '');
        return url.origin + (path || (type === 'Codex' ? '/v1' : ''));
    } catch {
        return t('invalidUrl');
    }
}

function matchesSearch(name, data, search) {
    if (!search) return true;
    if (/^#\d+$/.test(search)) return data.id === Number(search.slice(1));
    const tool = toolFor(data.type);
    const group = data.modelGroups?.[data.activeModelGroup];
    const agent = launcherAgents.get(tool);
    const label = tool === 'Claude' ? 'Claude Code (CC)' : tool === 'Codex' ? 'Codex CLI' : toolNames[tool];
    const aliases = (agent?.aliases || []).map(alias => 'ais ' + alias);
    return [name, data.id, data.email, data.type, label, commands[tool], agent?.keyLabel, ...aliases,
        data.model, group?.DEFAULT_MODEL,
        group?.ANTHROPIC_MODEL, data.ccrConfig?.defaultModel, data.activeModelGroup, displayBaseUrl(data), data.description]
        .some(value => String(value ?? '').toLowerCase().includes(search));
}

function renderAccounts({ updateProject = false } = {}) {
    if (!project) return;
    if (updateProject) renderProject();
    const container = byId('accountsContainer');
    const search = byId('searchInput').value.trim().toLowerCase();
    const type = byId('typeFilter').value;
    const filtered = Object.entries(accounts).filter(([name, data]) => {
        if (type && (type === 'cc' ? toolFor(data.type) !== 'Claude' : data.type !== type)) return false;
        return matchesSearch(name, data, search);
    });
    const hasAccounts = Object.keys(accounts).length > 0;
    byId('emptyState').classList.toggle('hidden', hasAccounts);
    if (!filtered.length && hasAccounts) {
        container.replaceChildren(el('div', { className: 'empty-state' }, [
            el('h2', {}, t('noResults')),
            launcherAgents.has(type) ? el('button', { className: 'btn btn-primary', onClick: () => showAddModal(type) },
                '+ ' + toolNames[type]) : null,
            el('button', { className: 'btn btn-secondary', onClick: () => {
                clearFilters();
                renderAccounts();
            } }, t('resetFilters'))
        ]));
        return;
    }
    container.replaceChildren(...filtered.map(([name, data]) => accountCard(name, data)));
}

function accountCard(name, data) {
    const { active, stale } = bindingFor(name, data.type);
    const agent = launcherAgents.get(data.type);
    let check;
    if (!agent || agent.baseUrl) {
        check = el('button', { className: 'btn btn-secondary btn-small', title: t('checkHint'),
            onClick: () => checkAccount(name, check) });
        renderCheck(check, data.lastCheck?.status);
    }
    const info = [];
    function field(label, value) {
        if (value) info.push(el('div', { className: 'account-field' }, [
            el('dt', {}, label), el('dd', {}, String(value))
        ]));
    }
    const { id, type, ccrConfig, modelGroups, activeModelGroup } = data;
    const group = modelGroups?.[activeModelGroup];
    if (agent) {
        if (!active) field(t('launchAfterBinding'), commands[type]);
        field(t('auth'), agent.keyLabel);
    }
    field('Base URL', displayBaseUrl(data));
    field(t('simpleModel'), data.model || group?.ANTHROPIC_MODEL || group?.DEFAULT_MODEL || ccrConfig?.defaultModel);
    if (type === 'Codex') {
        field('API', data.wireApi === 'chat' ? t('legacyChat') :
            'Responses' + (data.wireApi === 'env' ? ' · ' + (data.envKey || 'AIS_USER_API_KEY') : ''));
    }
    if (type === 'Claude') field(t('auth'), data.authMode === 'apiKey' ? 'API Key' : 'Bearer Token');
    field(t('modelGroups'), Object.keys(modelGroups || {}).map(k => k === activeModelGroup ? k + ' ✓' : k).join(', '));
    field('Provider', ccrConfig?.providerName);
    if (ccrConfig) {
        field('Background', ccrConfig.backgroundModel);
        field('Think', ccrConfig.thinkModel);
    }
    if (type !== 'Codex' && !agent) field(t('envShort'), Object.keys(data.customEnv || {}).join(', '));
    field(t('emailLabel'), data.email);
    field(t('notes'), data.description);
    return el('article', { className: 'account-record' + (stale ? ' stale' : active ? ' selected' : ''), 'data-account': name }, [
        el('div', { className: 'account-body' }, [
            el('div', { className: 'account-heading' }, [
                el('h3', {}, name),
                Number.isSafeInteger(id) && id > 0 ? copyCommand('ais use ' + id, id) : null,
                el('span', { className: 'account-type type-' + (agent ? 'launcher' : String(type).toLowerCase()) },
                    agent?.name || (type === 'Claude' ? 'Claude Code' : String(type || 'Other'))),
                active ? el('span', { className: stale ? 'pending' : 'current' }, t(stale ? 'stale' : 'current')) : null
            ]),
            el('dl', {}, info)
        ]),
        el('div', { className: 'account-actions' }, [
            agent && active && !stale ? copyCommand(commands[type]) : applyButton(name, { active, stale }),
            check,
            el('button', { className: 'btn btn-small btn-secondary', onClick: () => editAccount(name) }, t('edit')),
            el('button', { className: 'btn btn-small btn-danger', onClick: () => deleteAccount(name) }, t('delete'))
        ])
    ]);
}

async function useAccount(name, saved = false, trigger = null) {
    if (switching) return;
    switching = true;
    const container = trigger?.closest('#bindings, #accountsContainer');
    document.querySelectorAll('.apply-account').forEach(btn => { btn.disabled = true; });
    try {
        project = await requestJson(accountPath(name) + '/use', { method: 'POST' });
        ++loadRevision; // A refresh started before applying must not restore the old selection.
        const type = accounts[name]?.type;
        const { active, stale } = bindingFor(name, type);
        if (!active || stale) {
            showToast(t('stillStale'), 'error');
            return;
        }
        const command = type === 'CCR' ? 'ccr restart → ais cc' : commands[toolFor(type)];
        showToast(t('applied') + ' · ' + name + ' · ' + t('launch') + ' ' + command);
    } catch (error) {
        showToast(t(saved ? 'savedOnly' : 'applyFailed') + ' · ' + error.message, 'error');
    } finally {
        switching = false;
        renderAccounts({ updateProject: true });
        // Replacing a disabled button during a switch otherwise sends keyboard
        // focus to the start of the page.
        if (container && document.activeElement === document.body) {
            const item = Array.from(container.children).find(node => node.dataset.account === name);
            item?.querySelector('.apply-account, .command')?.focus({ preventScroll: true });
        }
    }
}

function renderCheck(button, status) {
    const checked = ['available', 'unstable', 'unavailable'].includes(status);
    button.replaceChildren(el('span', { className: 'account-status ' + (checked ? status : 'unknown') }),
        t(checked ? status : 'check'));
}

async function checkAccount(name, button) {
    button.disabled = true;
    button.textContent = t('checking');
    try {
        const result = await requestJson(accountPath(name) + '/check', { method: 'POST' });
        if (Object.hasOwn(accounts, name)) accounts[name].lastCheck = result;
        renderCheck(button, result.status);
        showToast(t(result.status) + ' · ' + t('checkHint'), result.status === 'available' ? 'success' : 'error');
    } catch (error) {
        renderCheck(button);
        showToast(error.message, 'error');
    } finally {
        button.disabled = false;
    }
}

function toggleEnvKeyField() {
    const enabled = byId('accountType').value === 'Codex' && byId('wireApi').value === 'env';
    byId('envKeyGroup').hidden = !enabled;
    byId('envKey').disabled = !enabled;
}

function setAuthDefault() {
    if (authSelected) return;
    const url = byId('apiUrl').value.trim();
    byId('authMode').value = !url || /^https:\/\/api\.anthropic\.com\/?$/i.test(url) ? 'apiKey' : 'token';
}

byId('authMode').addEventListener('change', () => { authSelected = true; });
byId('apiUrl').addEventListener('input', setAuthDefault);

function changeAccountType() {
    if (editingAccount) return;
    // Never carry credentials, endpoints, or advanced options to a different tool.
    const keep = ['accountType', 'accountName', 'email', 'description'].map(byId);
    const values = keep.map(input => input.value);
    byId('accountForm').reset();
    keep.forEach((input, index) => { input.value = values[index]; });
    fillAdvanced();
    byId('presetHint').hidden = true;
    byId('formError').textContent = '';
    authSelected = false;
    setAuthDefault();
    toggleModelFields();
}

function toggleModelFields() {
    const type = byId('accountType').value;
    const agent = launcherAgents.get(type);
    const codex = type === 'Codex';
    const claude = type === 'Claude';
    byId('launcherInfo').hidden = !agent;
    if (agent) {
        byId('launcherHint').textContent = t('launcherHint', { command: commands[type] });
        byId('agentHint').textContent = (currentLang === 'en' ? agent.hintEn : agent.hint) || '';
    }
    byId('keyLabel').textContent = agent ? agent.keyLabel + (editingAccount ? '' : ' *') :
        t(editingAccount ? 'apiKeyLabel' : 'apiKey');
    byId('apiKey').placeholder = t(editingAccount ? 'keepKey' : agent ? 'enterSecret' : 'apiKeyPlaceholder');
    byId('wireApiGroup').hidden = !codex;
    byId('customEnvGroup').hidden = codex || !!agent;
    byId('legacyChat').hidden = !codex || !editingAccount || accounts[editingAccount].wireApi !== 'chat';
    const showModel = codex || type === 'Droids' || !!agent?.model;
    byId('simpleModelGroup').hidden = !showModel;
    byId('simpleModel').disabled = !showModel;
    byId('simpleModel').required = !!agent?.modelRequired;
    byId('simpleModelLabel').textContent = t('simpleModel') + (agent?.modelRequired ? ' *' : '');
    byId('simpleModel').placeholder = agent?.modelPlaceholder || t(agent?.modelRequired ? 'requiredModelPlaceholder' : 'simpleModelPlaceholder');
    byId('claudeDefaultGroup').hidden = !claude || activeModelGroup !== null;
    byId('authGroup').hidden = !claude;
    byId('providerGroup').hidden = !claude;
    byId('modelSection').hidden = !claude && type !== 'CCR' && type !== 'Other';
    byId('claudeModelGroup').hidden = !claude && type !== 'Other';
    byId('ccrModelGroup').hidden = type !== 'CCR';
    byId('addModelGroupBtn').hidden = !claude && type !== 'Other';
    byId('apiUrlGroup').hidden = !!agent && !agent.baseUrl;
    byId('apiUrl').disabled = byId('apiUrlGroup').hidden;
    byId('apiUrl').placeholder = displayBaseUrl({ type }) || 'https://…';
    byId('codexHint').hidden = !codex;
    updateSaveOptions();
    toggleEnvKeyField();
}

function updateSaveOptions() {
    const type = byId('accountType').value;
    const { active: bound, stale } = bindingFor(editingAccount, type);
    const reapply = bound && (!launcherAgents.has(type) || stale);
    const saveOnly = byId('saveOnly');
    byId('boundHint').hidden = !bound;
    if (bound) byId('boundHint').textContent = t(reapply ? 'boundHint' : 'launcherBound', { command: commands[type] });
    // A launcher reads the bound account on each start. Saving is sufficient.
    byId('saveAndApply').hidden = bound && !reapply;
    saveOnly.className = 'btn ' + (bound && !reapply ? 'btn-primary' : 'btn-secondary');
    saveOnly.textContent = t(reapply ? 'saveOnly' : 'save');
    // Enter invokes the first submit button. A bound account should reapply
    // its edits, while an unbound account must not replace the current one.
    saveOnly.type = reapply ? 'button' : 'submit';
    saveOnly.onclick = reapply ? () => saveOnly.form.requestSubmit() : null;
}

function showAddModal(type) {
    const filter = byId('typeFilter').value;
    openAccountModal(null, { type: type || (filter && filter !== 'cc' ? filter : 'Claude') });
}

function editAccount(name) {
    openAccountModal(name, accounts[name]);
}

function openAccountModal(name, data) {
    editingAccount = name;
    byId('accountForm').reset();
    byId('formError').textContent = '';
    byId('modalTitle').textContent = t(name ? 'editAccountTitle' : 'addAccountTitle');
    byId('accountName').disabled = !!name;
    byId('accountName').value = name || '';
    byId('accountType').value = data.type || 'Claude';
    byId('accountType').disabled = !!name;
    byId('presetHint').hidden = true;
    byId('apiKey').required = !name;
    authSelected = !!name;
    byId('authMode').value = data.authMode === 'apiKey' ? 'apiKey' : 'token';
    byId('wireApi').value = data.wireApi === 'env' || data.envKey ? 'env' : 'responses';
    byId('envKey').value = data.envKey || 'AIS_USER_API_KEY';
    byId('simpleModel').value = data.model || '';
    for (const key of ['email', 'apiUrl', 'description']) byId(key).value = data[key] || '';
    setAuthDefault();
    for (const key of ['ProviderName', 'DefaultModel', 'BackgroundModel', 'ThinkModel']) {
        byId('ccr' + key).value = data.ccrConfig?.[key[0].toLowerCase() + key.slice(1)] || '';
    }
    const groups = data.modelGroups || (data.modelConfig ? { default: data.modelConfig } : null);
    fillAdvanced(data.customEnv, groups, data.activeModelGroup);
    byId('advancedContent').open = !!(modelGroupCount || envVarCount || data.ccrConfig || data.email || data.description);
    toggleModelFields();
    byId('accountModal').showModal();
    byId('accountModal').scrollTop = 0;
    byId(name ? 'apiKey' : 'accountName').focus({ preventScroll: true });
}

function closeModal() {
    byId('accountModal').close();
}

byId('accountModal').addEventListener('close', () => {
    byId('accountForm').reset();
    byId('envVarsList').replaceChildren();
    byId('modelGroupsList').replaceChildren();
});
byId('accountModal').addEventListener('cancel', event => {
    if (saving) event.preventDefault();
});

function addEnvVar(key = '', value = '') {
    const id = envVarCount++;
    const row = el('div', { className: 'env-var-item' }, [
        el('input', { type: 'text', placeholder: 'KEY', id: 'envKey' + id, value: key }),
        el('input', { type: maskEnvValue(key, value) !== value ? 'password' : 'text',
            placeholder: 'VALUE', id: 'envValue' + id, value }),
        el('button', { type: 'button', className: 'btn btn-danger btn-small',
            'aria-label': t('delete'), onClick: () => row.remove() }, '×')
    ]);
    byId('envVarsList').appendChild(row);
}

function addGroupEnvVarUI(groupId, key = '', value = '') {
    const list = byId('groupEnvList' + groupId);
    const row = el('div', { className: 'group-env-item' }, [
        el('input', { type: 'text', className: 'group-env-key', placeholder: 'KEY', value: key }),
        el('input', { type: maskEnvValue(key, value) !== value ? 'password' : 'text',
            className: 'group-env-value', placeholder: 'VALUE', value }),
        el('button', { type: 'button', className: 'btn btn-danger btn-small',
            'aria-label': t('delete'), onClick: () => row.remove() }, '×')
    ]);
    list.appendChild(row);
}

function fillAdvanced(env, modelGroups, activeGroup, labels = {}) {
    byId('envVarsList').replaceChildren();
    envVarCount = 0;
    Object.entries(env || {}).forEach(([key, value]) => addEnvVar(key, value));
    byId('modelGroupsList').replaceChildren();
    modelGroupCount = 0;
    activeModelGroup = null;
    Object.entries(modelGroups || {}).forEach(([key, config]) => {
        const id = addModelGroupUI(key, config, labels[key]);
        if (key === activeGroup) setActiveModelGroup(id);
    });
}

async function loadProviderPresets() {
    if (presetsRequest) return presetsRequest;
    presetsRequest = requestJson('/api/presets').then(presets => {
        for (const preset of presets) {
            byId('providerPreset').appendChild(el('option', { value: preset.key }, preset.name));
        }
        return presets;
    }).catch(() => { presetsRequest = null; return []; });
    return presetsRequest;
}

async function applyPreset() {
    const key = byId('providerPreset').value;
    const presets = await loadProviderPresets();
    if (byId('accountType').value !== 'Claude' || key !== byId('providerPreset').value) return;
    const preset = presets.find(p => p.key === key);
    byId('accountType').disabled = !!editingAccount || !!preset;
    byId('presetHint').hidden = !preset;
    if (!preset) return;
    byId('apiUrl').value = preset.apiUrl;
    setAuthDefault();
    byId('description').value = preset.description || '';
    const name = byId('accountName');
    if (!editingAccount && (!name.value || presets.some(p => p.key === name.value))) name.value = key;
    const groups = Object.entries(preset.modelGroups);
    fillAdvanced(preset.customEnv,
        Object.fromEntries(groups.map(([k, g]) => [k, g.config])),
        preset.defaultActiveGroup,
        Object.fromEntries(groups.map(([k, g]) => [k, g.label])));
    byId('advancedContent').open = true;
    byId('presetHint').textContent = t('presetAppliedHint', { name: preset.name });
    byId('apiKey').focus();
}

function addModelGroupUI(name, cfg = {}, label) {
    if (name == null) name = prompt(t('modelGroupName'))?.trim();
    if (!name) return;
    const id = modelGroupCount++;
    const first = activeModelGroup === null;
    if (first) {
        activeModelGroup = id;
        if (!byId('claudeDefaultGroup').hidden && byId('claudeDefault').value && !Object.keys(cfg).length) {
            cfg = { DEFAULT_MODEL: byId('claudeDefault').value };
        }
        byId('claudeDefaultGroup').hidden = true;
    }
    const item = buildModelGroupItem(id, name, cfg, first, label);
    byId('modelGroupsList').appendChild(item);
    Object.keys(cfg).filter(k => !MODEL_KEY_NAMES.includes(k)).forEach(k => addGroupEnvVarUI(id, k, cfg[k]));
    if (!Object.keys(cfg).length) item.classList.add('expanded');
    return id;
}

function removeModelGroupUI(id) {
    byId('modelGroup' + id).remove();
    if (activeModelGroup !== id) return;
    const first = byId('modelGroupsList').firstElementChild;
    if (first) setActiveModelGroup(Number(first.id.replace('modelGroup', '')));
    else {
        activeModelGroup = null;
        byId('claudeDefault').value = '';
        toggleModelFields();
    }
}

function setActiveModelGroup(id) {
    activeModelGroup = id;
    byId('modelGroupsList').querySelectorAll('.model-group-item').forEach(item => {
        const key = item.id.replace('modelGroup', '');
        byId('activeBadge' + key).style.display = +key === id ? '' : 'none';
        byId('setActiveBtn' + key).style.display = +key === id ? 'none' : '';
    });
}

function formDataForAccount() {
    const value = id => byId(id).value.trim();
    const type = value('accountType');
    if (editingAccount && type !== accounts[editingAccount]?.type) throw new Error(t('typeLocked'));
    const data = {
        type, apiKey: value('apiKey'), apiUrl: value('apiUrl'),
        email: value('email'), description: value('description')
    };
    const agent = launcherAgents.get(type);
    if (agent) {
        if (!agent.baseUrl) data.apiUrl = '';
        if (agent.model && value('simpleModel')) data.model = value('simpleModel');
        if (agent.modelRequired && !data.model) throw new Error(t('modelRequired'));
        return data;
    }
    const env = Object.create(null);
    byId('envVarsList').querySelectorAll('.env-var-item').forEach(item => {
        const [key, val] = item.querySelectorAll('input');
        if (key.value.trim()) env[key.value.trim()] = val.value;
    });
    if (type === 'Codex') {
        if (editingAccount && accounts[editingAccount]?.type === type && accounts[editingAccount].customEnv) {
            data.customEnv = accounts[editingAccount].customEnv;
        }
    } else if (Object.keys(env).length) data.customEnv = env;
    if (type === 'Codex' || type === 'Droids') {
        if (value('simpleModel')) data.model = value('simpleModel');
        if (type === 'Codex') {
            data.wireApi = value('wireApi');
            if (data.wireApi === 'env') data.envKey = value('envKey') || 'AIS_USER_API_KEY';
        }
    } else if (type === 'CCR') {
        const providerName = value('ccrProviderName');
        const defaultModel = value('ccrDefaultModel');
        const backgroundModel = value('ccrBackgroundModel');
        const thinkModel = value('ccrThinkModel');
        if (!providerName || !defaultModel || !backgroundModel || !thinkModel) {
            byId('advancedContent').open = true;
            throw new Error(t('ccrRequired'));
        }
        const models = [...new Set([defaultModel, backgroundModel, thinkModel])];
        data.ccrConfig = { providerName, models, defaultModel, backgroundModel, thinkModel };
    } else {
        if (type === 'Claude') data.authMode = value('authMode');
        const groups = Object.create(null);
        byId('modelGroupsList').querySelectorAll('.model-group-item').forEach(item => {
            const id = Number(item.id.replace('modelGroup', ''));
            const name = value('groupName' + id);
            if (Object.hasOwn(groups, name)) throw new Error(t('duplicateGroup'));
            const cfg = Object.create(null);
            for (const [field, , key] of MODEL_GROUP_FIELDS) {
                if (value(field + id)) cfg[key] = value(field + id);
            }
            item.querySelectorAll('.group-env-item').forEach(pair => {
                const key = pair.querySelector('.group-env-key').value.trim();
                if (key && !MODEL_KEY_NAMES.includes(key)) cfg[key] = pair.querySelector('.group-env-value').value;
            });
            groups[name] = cfg;
            if (activeModelGroup === id) data.activeModelGroup = name;
        });
        if (Object.keys(groups).length) data.modelGroups = groups;
        else if (type === 'Claude' && value('claudeDefault')) {
            data.modelGroups = { default: { DEFAULT_MODEL: value('claudeDefault') } };
            data.activeModelGroup = 'default';
        }
    }
    return data;
}

async function saveAccount(event) {
    event.preventDefault();
    if (saving) return;
    const name = editingAccount || byId('accountName').value.trim();
    const apply = event.submitter?.id === 'saveAndApply';
    const errorBox = byId('formError');
    const buttons = byId('accountForm').querySelectorAll('.form-actions button');
    errorBox.textContent = '';
    saving = true;
    buttons.forEach(btn => { btn.disabled = true; });
    try {
        if (!name) throw new Error(t('nameRequired'));
        const data = formDataForAccount();
        if (!editingAccount && !data.apiKey) throw new Error(t('keyRequired'));
        if (!editingAccount && Object.hasOwn(accounts, name)) throw new Error(t('duplicate'));
        await requestJson(editingAccount ? accountPath(name) : '/api/accounts', {
            method: editingAccount ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, ...data })
        });
        closeModal();
        if (!editingAccount) clearFilters();
        await loadAccounts();
        if (apply) await useAccount(name, true);
        else if (project) {
            const { active, stale } = bindingFor(name, data.type);
            showToast(t(stale ? 'savedStale' : active ? 'savedCurrent' : 'saveSuccess'), stale ? 'warning' : 'success');
        }
    } catch (error) {
        errorBox.textContent = error.message || t('saveFailed');
        errorBox.scrollIntoView({ block: 'nearest' });
    } finally {
        saving = false;
        buttons.forEach(btn => { btn.disabled = false; });
    }
}

async function deleteAccount(name) {
    const promptKey = launcherAgents.has(accounts[name]?.type) ? 'confirmDeleteLauncher' : 'confirmDelete';
    if (!confirm(t(promptKey, { name }))) return;
    try {
        await requestJson(accountPath(name), { method: 'DELETE' });
        showToast(t('deleteSuccess'));
        await loadAccounts();
    } catch (error) {
        showToast(error.message || t('deleteFailed'), 'error');
    }
}

async function exportAccounts() {
    if (!confirm(t('exportWarning'))) return;
    try {
        const response = await fetch('/api/export');
        if (!response.ok) throw new Error();
        const url = URL.createObjectURL(await response.blob());
        const a = el('a', { href: url, download: 'ais-accounts-export.json' });
        a.click();
        URL.revokeObjectURL(url);
        showToast(t('exportSuccess'));
    } catch {
        showToast(t('exportFailed'), 'error');
    }
}

function confirmImport(names) {
    const dialog = byId('importModal');
    const duplicates = names.filter(name => Object.hasOwn(accounts, name));
    byId('importSummary').textContent = t('importPreview', { count: names.length, matches: duplicates.length });
    byId('importOverwrite').checked = false;
    byId('importOverwriteGroup').hidden = !duplicates.length;
    byId('importList').replaceChildren(...names.map(name => el('li', {}, [
        name, Object.hasOwn(accounts, name) ? el('span', { className: 'pending' }, t('existing')) : null
    ])));
    // Escape does not reset a dialog's returnValue from the last submission.
    dialog.returnValue = 'cancel';
    return new Promise(resolve => {
        dialog.addEventListener('close', () => {
            const accepted = dialog.returnValue === 'import';
            byId('importList').replaceChildren();
            resolve(accepted ? { overwrite: duplicates.length > 0 && byId('importOverwrite').checked } : null);
        }, { once: true });
        dialog.showModal();
    });
}

async function importAccounts(input) {
    const file = input.files[0];
    if (!file) return;
    try {
        const data = JSON.parse(await file.text());
        const batch = data?.accounts;
        if (!batch || Array.isArray(batch) || typeof batch !== 'object' || !Object.keys(batch).length) {
            throw new Error(t('invalidImport'));
        }
        const decision = await confirmImport(Object.keys(batch));
        if (!decision) return;
        const result = await requestJson('/api/import', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accounts: batch, overwrite: decision.overwrite })
        });
        showToast(t('importMessage', result));
        await loadAccounts();
    } catch (error) {
        showToast(t('importFailed') + ' · ' + (error instanceof SyntaxError ? t('invalidImport') : error.message), 'error');
    } finally {
        input.value = '';
    }
}
