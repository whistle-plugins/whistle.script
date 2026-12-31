const vm = require('vm');
const fs = require('fs');
const path = require('path');
const iconv = require('iconv-lite');
const { LRUCache } = require('lru-cache');

const storage = new LRUCache({ max: 512, ttl: 60000 });
const fileScripts = new LRUCache({ max: 512 });
const GLOBAL_VARS = [
  'URL',
  'URLSearchParams',
  'Buffer',
  'clearImmediate',
  'clearInterval',
  'clearTimeout',
  'setImmediate',
  'setInterval',
  'setTimeout',
  'console',
];
/* eslint-disable no-console */
const TIMEOUT = 600;
const FILE_STAT_TTL = 1000;
const RULE_VALUE_RE = /^([\w.-]+)(?:\((.*)\))?$/;
const scripts = {};
const sources = {};
const VM_OPTIONS = {
  displayErrors: false,
  timeout: TIMEOUT,
};

const getScript = (code, name) => {
  code = code && code.trim();
  if (!code) {
    return;
  }
  code = `const d = require('domain').create();
          d.on('error', console.error);
          d.run(() => {
            ${code}
          });`;
  try {
    return new vm.Script(`(function(){\n${code}\n})()`, { filename: name });
  } catch (err) {
    console.error(err);
  }
};

const execScript = (script, value) => {
  if (!script) {
    return {};
  }
  const exportsObj = {};
  const sandbox = {
    require,
    iconv,
    process: {
      args: value ? value.split(',') : [],
    },
    exports: exportsObj,
    module: { exports: exportsObj },
    storage: {
      get: (key) => storage.get(key),
      set: (key, val) => storage.set(key, val),
      remove: (key) => storage.delete(key),
    },
  };
  GLOBAL_VARS.forEach((key) => {
    sandbox[key] = global[key];
  });
  const context = vm.createContext(sandbox);
  try {
    script.runInContext(context, VM_OPTIONS);
    return context.module.exports || {};
  } catch (err) {
    console.error(err);
  }
  return {};
};

const parseRuleValue = (ctx) => {
  let { ruleValue } = ctx.req.originalReq;
  ctx.scriptValue = '';
  if (!ruleValue) {
    return '';
  }
  let value = '';
  const match = RULE_VALUE_RE.exec(ruleValue);
  if (match) {
    value = match[2] || '';
    const script = scripts[match[1]];
    if (!script) {
      return '';
    }
    ctx.scriptValue = value;
    return { script, value };
  }
  const last = ruleValue.length - 1;
  if (ruleValue[last] === ')') {
    const start = ruleValue.lastIndexOf('(');
    if (start !== -1) {
      value = ruleValue.slice(start + 1, last);
      ruleValue = ruleValue.slice(0, start);
    }
  }
  if (!ruleValue) {
    return '';
  }
  return new Promise((resolve) => {
    const filePath = path.resolve(ruleValue);
    const cached = fileScripts.get(filePath);
    // 短 TTL 内跳过 stat，避免高频请求下每个请求都做一次文件系统调用
    if (cached && Date.now() - cached.checkedAt < FILE_STAT_TTL) {
      ctx.scriptValue = value;
      return resolve({ script: cached.script, value });
    }
    fs.stat(filePath, (statErr, stat) => {
      if (statErr) {
        fileScripts.delete(filePath);
        return resolve('');
      }
      if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
        cached.checkedAt = Date.now();
        ctx.scriptValue = value;
        return resolve({ script: cached.script, value });
      }
      fs.readFile(filePath, 'utf8', (err, code) => {
        if (err) {
          fileScripts.delete(filePath);
          return resolve('');
        }
        const script = getScript(code, filePath);
        if (!script) {
          fileScripts.delete(filePath);
          return resolve('');
        }
        fileScripts.set(filePath, { mtimeMs: stat.mtimeMs, size: stat.size, script, checkedAt: Date.now() });
        ctx.scriptValue = value;
        resolve({ script, value });
      });
    });
  });
};

exports.get = (name) => {
  return scripts[name];
};

exports.getHandler = async (ctx) => {
  const { script, value } = await parseRuleValue(ctx);
  return execScript(script, value);
};

const set = (name, text) => {
  if (typeof text === 'string') {
    sources[name] = text;
    scripts[name] = getScript(text, name);
  } else {
    delete sources[name];
    scripts[name] = text;
  }
};
exports.set = set;

exports.rename = (name, newName) => {
  const script = scripts[name];
  const source = sources[name];
  delete scripts[name];
  delete sources[name];
  if (script) {
    if (typeof source === 'string') {
      sources[newName] = source;
      scripts[newName] = getScript(source, newName);
    } else {
      scripts[newName] = script;
    }
  }
};

exports.remove = (name) => {
  delete scripts[name];
  delete sources[name];
};

exports.load = (s) => {
  s.getFileList().forEach(({ name, data }) => {
    set(name, data);
  });
};
