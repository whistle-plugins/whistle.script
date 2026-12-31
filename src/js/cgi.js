var $ = require('jquery');

function createCgi(url, settings) {
	var self = this;
	if (typeof url == 'string') {
		url = {url: url};
	}
	settings = $.extend({dataType: 'json'}, settings, url);
	url = url.url;
	var queue = [];
	var active;
	
	function cgiFn(data, callback, options) {
		var opts = {url: typeof url == 'function' ? url() : url};
		if (typeof data == 'function') {
			options = callback;
			callback = data;
			data = null;
		} else {
			opts.data = data;
		}
		
		options = $.extend({}, settings, options, opts);
		if (active) {
			var mode = options.mode;
			if (mode == 'ignore') {
				return;
			}
			if (mode == 'cancel') {
				var prev = active;
				prev.canceled = true;
				active = null;
				prev.xhr.abort();
			} else if (mode == 'chain') {
				queue.push([data, callback, options]);
				return;
			}
		}
		
		var current = {canceled: false, xhr: null};
		active = current;
		var execCallback = function(data, xhr) {
			if (current.canceled) {
				callback && callback.call(this, false, xhr);
				return;
			}
			if (active === current) {
				active = null;
			}
			callback && callback.call(this, data, xhr);
			var args = queue.shift();
			args && cgiFn.apply(self, args);
		};
		options.success = function(data, statusText, xhr) {
			execCallback.call(this, data, xhr);
		};
		options.error = function(xhr) {
			execCallback.call(this, false, xhr)
		};
		
		current.xhr = $.ajax(options);
		return current.xhr;
	}
	
	return cgiFn;
}

function create(obj, settings) {
	var cgi = {};
	Object.keys(obj).forEach(function(name) {
		cgi[name] = createCgi(obj[name], settings);
	});
	return cgi;
}

module.exports = create;