const handler = require('../[...path].js');

module.exports = function promotionHandler(req, res) {
  const id = String(req.query?.id || '');
  req.query = { ...req.query, path: `promotions/${id}` };
  return handler(req, res);
};
