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
        }),
        redis: Infrastructure.normalizeRedis({
            host: body.redisHost,
            port: body.redisPort,
            username: body.redisUsername,
            password: body.redisPassword,
            database: body.redisDatabase,
            tls: body.redisTls
        })
    };
}

async function testPostgresFromBody(body?: Body | null) {
    var infrastructure = fromBody(body);
    return Infrastructure.testPostgres(infrastructure.postgres);
}

async function testRedisFromBody(body?: Body | null) {
    var infrastructure = fromBody(body);
    return Infrastructure.testRedis(infrastructure.redis);
}

async function initialize(body: Body | null | undefined, owner: Owner) {
    var infrastructure = fromBody(body), pgResult: unknown, redisResult: unknown;
    pgResult = await Infrastructure.testPostgres(infrastructure.postgres);
    redisResult = await Infrastructure.testRedis(infrastructure.redis);
    await Migrations.runMigrations(infrastructure.postgres);
    await Migrations.upsertOwner(infrastructure.postgres, owner);
    return {
        infrastructure: infrastructure,
        postgres: pgResult,
        redis: redisResult
    };
}

const api = {fromBody, testPostgresFromBody, testRedisFromBody, initialize};
module.exports = api;
export type Api = typeof api;
