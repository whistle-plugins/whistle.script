
const { isValidName } = require('../../util');

module.exports = (ctx) => {
  const { name } = ctx.request.body;
  if (isValidName(name)) {
    ctx.storage.removeFile(name);
    ctx.scripts.remove(name);
  }
  ctx.body = { ec: 0 };
};
