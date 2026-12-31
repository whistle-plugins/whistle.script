
const { isValidName } = require('../../util');

module.exports = (ctx) => {
  const { name, newName } = ctx.request.body;
  if (isValidName(name) && isValidName(newName) && name !== newName) {
    ctx.storage.renameFile(name, newName);
    ctx.scripts.rename(name, newName);
  }
  ctx.body = { ec: 0 };
};
