
const { isValidName } = require('../../util');

module.exports = (ctx) => {
  const { name, value } = ctx.request.body;
  if (isValidName(name)) {
    const text = typeof value === 'string' ? value : '';
    ctx.storage.writeFile(name, text);
    ctx.scripts.set(name, text);
  }
  ctx.body = { ec: 0 };
};
