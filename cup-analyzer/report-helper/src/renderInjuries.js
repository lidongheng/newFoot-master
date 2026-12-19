'use strict';

const { renderMarkdown, renderHtml } = require('./renderRankings');

module.exports = {
  renderInjuries: (result) => renderMarkdown(result, 'injuries'),
  renderInjuriesHtml: (result) => renderHtml(result, 'injuries'),
};
