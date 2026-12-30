const handler = require('../[...path].js');

module.exports = function inventoryHandler(req, res) {
  const id = String(req.query?.id || '');
  req.query = { ...req.query, path: `inventory/${id}` };
  return handler(req, res);
};
