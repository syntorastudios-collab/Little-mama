const handler = require('../[...path].js');

module.exports = function productHandler(req, res) {
  const id = String(req.query?.id || '');
  req.query = { ...req.query, path: `products/${id}` };
  return handler(req, res);
};
