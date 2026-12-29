(function() {
    'use strict';

    type Mode = 'login' | 'register';
    interface Character {id: number | string; name: string}
    interface Session {loggedIn?: boolean; character?: Character; accessMode?: string; registrationEnabled?: boolean}
    interface Policy {accessMode?: string; registrationEnabled?: boolean; accountsEnabled?: boolean}
    interface State {policy: Policy | null; session: Session | null; mode: Mode; identityObservers: MutationObserver[]}
    type RequestError = Error & {status?: number; code?: string};

    var state: State = {
        policy: null,
        session: null,
        mode: 'login',
        identityObservers: []
    };

    window.BQAuthState = state;

    function request<T>(path: string, options: RequestInit): Promise<T> {
        options = options || {};
        options.credentials = 'same-origin';
        options.headers = Object.assign({'content-type': 'application/json'}, options.headers || {});
        return fetch(path, options).then(function(response) {
            return response.json().catch(function() { return {}; }).then(function(data) {
                if(!response.ok) {
                    var error: RequestError = new Error(data.error || 'Anmeldung fehlgeschlagen.');
                    error.status = response.status;
                    error.code = data.code;
                    throw error;
                }
                return data;
            });
        });
    }

    function element<K extends keyof HTMLElementTagNameMap>(tag: K, attrs?: Record<string, string>, text?: string): HTMLElementTagNameMap[K] {
        var node = document.createElement(tag), key: string;
        attrs = attrs || {};
        for(key in attrs) {
            if(Object.prototype.hasOwnProperty.call(attrs, key)) {
                if(key === 'className') { node.className = attrs[key]!; }
                else if(key === 'type') { (node as HTMLInputElement).type = attrs[key]!; }
                else { node.setAttribute(key, attrs[key]!); }
            }
        }
        if(text !== undefined) { node.textContent = text; }
        return node;
    }

    function buildModal() {
        if(document.getElementById('bq-auth-modal')) { return; }

        var modal = element('div', {id: 'bq-auth-modal', hidden: 'hidden'}),
            card = element('div', {id: 'bq-auth-card'}),
            title = element('h2', {id: 'bq-auth-title'}, 'Anmelden'),
            description = element('p', {id: 'bq-auth-description'}, 'Melde dich an, um deinen Helden vom Server zu laden.'),
            tabs = element('div', {id: 'bq-auth-tabs'}),
            loginTab = element('button', {type: 'button', id: 'bq-auth-tab-login', className: 'active'}, 'Anmelden'),
            registerTab = element('button', {type: 'button', id: 'bq-auth-tab-register'}, 'Konto erstellen'),
            userLabel = element('label', {for: 'bq-auth-username'}, 'Benutzername'),
            userInput = element('input', {id: 'bq-auth-username', maxlength: '32', autocomplete: 'username'}),
            passLabel = element('label', {for: 'bq-auth-password'}, 'Passwort'),
            passInput = element('input', {id: 'bq-auth-password', type: 'password', maxlength: '128', autocomplete: 'current-password'}),
            characterWrap = element('div', {id: 'bq-auth-register-character', hidden: 'hidden'}),
            characterLabel = element('label', {for: 'bq-auth-character'}, 'Heldenname'),
            characterInput = element('input', {id: 'bq-auth-character', maxlength: '15', autocomplete: 'off'}),
            actions = element('div', {id: 'bq-auth-actions'}),
            cancel = element('button', {type: 'button', id: 'bq-auth-cancel'}, 'Abbrechen'),
            submit = element('button', {type: 'button', id: 'bq-auth-submit'}, 'Anmelden'),
            message = element('div', {id: 'bq-auth-message', role: 'status'});

        tabs.appendChild(loginTab);
        tabs.appendChild(registerTab);
        characterWrap.appendChild(characterLabel);
        characterWrap.appendChild(characterInput);
        actions.appendChild(cancel);
        actions.appendChild(submit);

        card.appendChild(title);
        card.appendChild(description);
        card.appendChild(tabs);
        card.appendChild(userLabel);
        card.appendChild(userInput);
        card.appendChild(passLabel);
        card.appendChild(passInput);
        card.appendChild(characterWrap);
        card.appendChild(actions);
        card.appendChild(message);
        modal.appendChild(card);
        document.body.appendChild(modal);

        loginTab.addEventListener('click', function() { setMode('login'); });
        registerTab.addEventListener('click', function() { setMode('register'); });
        cancel.addEventListener('click', function() {
            if(state.policy && state.policy.accessMode === 'account_only' && !state.session) { return; }
            closeModal();
        });
        submit.addEventListener('click', submitAuth);
        passInput.addEventListener('keydown', function(event) {
            if(event.key === 'Enter') { submitAuth(); }
        });
        characterInput.addEventListener('keydown', function(event) {
            if(event.key === 'Enter') { submitAuth(); }
        });
    }

    function byId<T extends HTMLElement = HTMLElement>(id: string) { return document.getElementById(id) as T; }

    function setMode(mode: Mode) {
        state.mode = mode;
        var register = mode === 'register';
        byId('bq-auth-tab-login').className = register ? '' : 'active';
        byId('bq-auth-tab-register').className = register ? 'active' : '';
        byId('bq-auth-register-character').hidden = !register;
        byId('bq-auth-title').textContent = register ? 'Konto erstellen' : 'Anmelden';
        byId('bq-auth-description').textContent = register ?
            'Konto und Held werden auf dem Server gespeichert.' :
            'Melde dich an, um deinen Helden vom Server zu laden.';
        byId('bq-auth-submit').textContent = register ? 'Konto erstellen' : 'Anmelden';
        byId('bq-auth-password').setAttribute('autocomplete', register ? 'new-password' : 'current-password');
        showMessage('', '');
    }

    function showMessage(message: string, type: string) {
        var node = document.getElementById('bq-auth-message');
        if(!node) { return; }
        node.className = type || '';
        node.textContent = message || '';
    }

    function openModal(mode?: Mode) {
        buildModal();
        setMode(mode || 'login');
        byId('bq-auth-modal').hidden = false;
        setTimeout(function() {
            var input = document.getElementById('bq-auth-username');
            if(input) { input.focus(); }
        }, 0);
    }

    function closeModal() {
        var modal = document.getElementById('bq-auth-modal');
        if(modal) { modal.hidden = true; }
    }

    function clearIdentityObservers() {
        state.identityObservers.forEach(function(observer) {
            try { observer.disconnect(); } catch(ignore) {}
        });
        state.identityObservers = [];
    }

    function lockAccountIdentity(character: Character) {
        var nameInput = document.getElementById('username') as HTMLInputElement | null,
            storedName = document.getElementById('playername'),
            name = character.name;

        clearIdentityObservers();

        function enforceInput() {
            if(!state.session || !state.session.character) { return; }
            if(nameInput!.value !== name) { nameInput!.value = name; }
            if(nameInput!.getAttribute('value') !== name) { nameInput!.setAttribute('value', name); }
            nameInput!.readOnly = true;
        }

        function enforceStoredName() {
            if(!state.session || !state.session.character) { return; }
            if(storedName!.textContent !== name) { storedName!.textContent = name; }
        }

        if(nameInput) {
            enforceInput();
            nameInput.addEventListener('input', enforceInput);
            if(window.MutationObserver) {
                var inputObserver = new MutationObserver(enforceInput);
                inputObserver.observe(nameInput, {attributes: true, attributeFilter: ['value', 'readonly']});
                state.identityObservers.push(inputObserver);
            }
        }

        if(storedName) {
            enforceStoredName();
            if(window.MutationObserver) {
                var nameObserver = new MutationObserver(enforceStoredName);
                nameObserver.observe(storedName, {childList: true, characterData: true, subtree: true});
                state.identityObservers.push(nameObserver);
            }
        }
    }

    function applyAccount(session: Session) {
        state.session = session && session.loggedIn ? session : null;
        var character = state.session && state.session.character,
            nameInput = document.getElementById('username') as HTMLInputElement | null;

        if(character) {
            lockAccountIdentity(character);
            document.body.classList.remove('bq-account-required');
            renderAccountBadge();
            closeModal();
        } else {
            clearIdentityObservers();
            if(nameInput) {
                if(state.policy && state.policy.accessMode === 'account_only') {
                    nameInput.value = '';
                    nameInput.setAttribute('value', '');
                    nameInput.readOnly = true;
                } else {
                    nameInput.readOnly = false;
                }
            }
            renderAccountBadge();
        }
    }

    function removeAccountWidgets() {
        ['bq-account-button', 'bq-account-badge'].forEach(function(id) {
            var node = document.getElementById(id);
            if(node && node.parentNode) { node.parentNode.removeChild(node); }
        });
    }

    function widgetHost() {
        return document.querySelector('.parchment-middle') || document.getElementById('intro') || document.body;
    }

    function renderAccountBadge() {
        removeAccountWidgets();
        if(!state.policy || state.policy.accessMode === 'name_only') { return; }

        var host = widgetHost(), wrapper: HTMLDivElement, button: HTMLButtonElement, logout: HTMLButtonElement;
        if(state.session && state.session.loggedIn) {
            wrapper = element('div', {id: 'bq-account-badge'});
            wrapper.appendChild(document.createTextNode('Konto: ' + state.session.character!.name));
            logout = element('button', {type: 'button'}, 'Abmelden');
            logout.addEventListener('click', function(event) {
                event.preventDefault();
                event.stopPropagation();
                request('/api/auth/logout', {method: 'POST', body: '{}'}).then(function() {
                    window.location.reload();
                }).catch(function(error: RequestError) {
                    alert(error.message);
                });
            });
            wrapper.appendChild(logout);
            host.appendChild(wrapper);
            return;
        }

        wrapper = element('div', {id: 'bq-account-button'});
        button = element('button', {type: 'button'}, state.policy.accessMode === 'account_only' ? 'Anmelden' : 'Anmelden');
        button.addEventListener('click', function(event) {
            event.preventDefault();
            event.stopPropagation();
            openModal('login');
        });
        wrapper.appendChild(button);
        host.appendChild(wrapper);
    }

    function submitAuth() {
        var username = byId<HTMLInputElement>('bq-auth-username').value,
            password = byId<HTMLInputElement>('bq-auth-password').value,
            characterName = byId<HTMLInputElement>('bq-auth-character').value,
            endpoint = state.mode === 'register' ? '/api/auth/register' : '/api/auth/login',
            payload: {username: string; password: string; characterName?: string} = {username: username, password: password},
            submit = byId<HTMLButtonElement>('bq-auth-submit');

        if(state.mode === 'register') { payload.characterName = characterName; }
        submit.disabled = true;
        showMessage(state.mode === 'register' ? 'Konto wird erstellt...' : 'Anmeldung läuft...', '');
        request<Session>(endpoint, {method: 'POST', body: JSON.stringify(payload)}).then(function(session) {
            showMessage('Fertig.', 'ok');
            applyAccount(session);
        }).catch(function(error: RequestError) {
            showMessage(error.message, 'error');
        }).then(function() {
            submit.disabled = false;
        });
    }

    function protectAccountOnlyClicks() {
        document.addEventListener('click', function(event) {
            if(!state.policy || state.policy.accessMode !== 'account_only' || state.session) { return; }
            var target = event.target as Element | null;
            if(target && (target.closest ? target.closest('.play') : null)) {
                event.preventDefault();
                event.stopPropagation();
                if(event.stopImmediatePropagation) { event.stopImmediatePropagation(); }
                openModal('login');
            }
        }, true);
    }

    function loadInitialState() {
        return request<Session>('/api/auth/session', {method: 'GET'}).then(function(session) {
            state.policy = {
                accessMode: session.accessMode,
                registrationEnabled: session.registrationEnabled,
                accountsEnabled: session.accessMode !== 'name_only'
            };
            if(!state.policy.registrationEnabled) {
                var registerTab = document.getElementById('bq-auth-tab-register');
                if(registerTab) { registerTab.style.display = 'none'; }
            }
            applyAccount(session);
            if(state.policy.accessMode === 'account_only' && !state.session) {
                document.body.classList.add('bq-account-required');
                openModal('login');
            }
            return state;
        }).catch(function() {
            return request<Policy>('/api/auth/policy', {method: 'GET'}).then(function(policy) {
                state.policy = policy;
                renderAccountBadge();
                if(policy.accessMode === 'account_only') {
                    document.body.classList.add('bq-account-required');
                    openModal('login');
                }
                return state;
            }).catch(function() {
                state.policy = {accessMode: 'name_only', registrationEnabled: false, accountsEnabled: false};
                return state;
            });
        });
    }

    function init() {
        buildModal();
        protectAccountOnlyClicks();
        return loadInitialState();
    }

    window.BQAuth = {
        openLogin: function() { openModal('login'); },
        getCharacterName: function() {
            return state.session && state.session.character ? state.session.character.name : null;
        },
        isLoggedIn: function() { return Boolean(state.session); }
    };

    window.BQAuthReady = new Promise<unknown>(function(resolve) {
        if(document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', resolve, {once: true});
        } else {
            resolve(undefined);
        }
    }).then(init);
})();
