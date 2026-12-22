/* AI Vector Tracer v2.0 Web Worker. Runs the full trace without blocking the UI. */
importScripts('./vendor/imagetracer.js', './trace-core.js?v=2.1.1');

self.onmessage = function (event) {
  var data = event.data || {};
  try {
    var result = self.TraceCore.trace(data, self.ImageTracer);
    self.postMessage({ id: data.id, result: result });
  } catch (err) {
    self.postMessage({
      id: data.id,
      error: (err && err.message) ? err.message : String(err)
    });
  }
};
