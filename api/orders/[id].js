const handler = require('../[...path].js');

module.exports = function orderHandler(req, res) {
  const id = String(req.query?.id || '');
  req.query = { ...req.query, path: `orders/${id}` };
  return handler(req, res);
};
