const port = window.location.port ?
    parseInt(window.location.port, 10) :
    (window.location.protocol === 'https:' ? 443 : 80);
const endpoint = {
    host: window.location.hostname,
    port: port,
    dispatcher: false
};

interface Config {
    local?: typeof endpoint;
    dev: typeof endpoint;
    build: typeof endpoint;
}

const config: Config = {
    dev: endpoint,
    build: endpoint
};

export default config;
