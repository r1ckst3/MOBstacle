'use strict';
type Body = {[field: string]: unknown};
type Owner = Parameters<import('../storage/migrations.cts').Api['upsertOwner']>[1];

var Infrastructure = (require('../storage/infrastructure.cts') as import('../storage/infrastructure.cts').Api),
    Migrations = (require('../storage/migrations.cts') as import('../storage/migrations.cts').Api);

function fromBody(body?: Body | null) {
    body = body || {};
    return {
        postgres: Infrastructure.normalizePostgres({
            host: body.pgHost,
            port: body.pgPort,
            database: body.pgDatabase,
            user: body.pgUser,
            password: body.pgPassword,
            ssl: body.pgSsl
        })
    };
}

async function testPostgresFromBody(body?: Body | null) {
    var infrastructure = fromBody(body);
    return Infrastructure.testPostgres(infrastructure.postgres);
}

async function initialize(body: Body | null | undefined, owner: Owner) {
    var infrastructure = fromBody(body), pgResult: unknown;
    pgResult = await Infrastructure.testPostgres(infrastructure.postgres);
    await Migrations.runMigrations(infrastructure.postgres);
    await Migrations.upsertOwner(infrastructure.postgres, owner);
    return {
        infrastructure: infrastructure,
        postgres: pgResult
    };
}

const api = {fromBody, testPostgresFromBody, initialize};
module.exports = api;
export type Api = typeof api;
