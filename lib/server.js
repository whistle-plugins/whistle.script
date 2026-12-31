const iconv = require('iconv-lite');
const scripts = require('./scripts');
const setupWsServer = require('./wsServer');
const util = require('./util');

module.exports = (server, options) => {
  server.on('request', async (req, res) => {
    if (util.isRemote(req)) {
      return req.passThrough();
    }
    const ctx = util.getContext(req, res);
    ctx.getStreamBuffer = util.getStreamBuffer;
    ctx.getCharset = util.getCharset;
    ctx.isText = util.isText;
    ctx.iconv = iconv;
    ctx.options = options;
    const { handleRequest } = await scripts.getHandler(ctx);
    if (!util.isFunction(handleRequest)) {
      return req.passThrough();
    }
    const { dataSource, clearup } = util.getDataSource();
    ctx.dataSource = dataSource;
    const canListenRes = typeof res.once === 'function';
    if (canListenRes) {
      res.once('finish', clearup);
      res.once('close', clearup);
    }
    req.on('error', clearup);
    try {
      await handleRequest(ctx, req.request);
    } catch (err) {
      clearup();
      req.emit('error', err);
      console.error(err); // eslint-disable-line
    } finally {
      if (!canListenRes) {
        clearup();
      }
    }
  });
  setupWsServer(server, options);
};
