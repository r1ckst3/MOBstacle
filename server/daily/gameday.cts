'use strict';
const gameDay = (now = new Date()): number =>
    Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() - 4) / 86400000);
module.exports = gameDay;
export type Api = typeof gameDay;
