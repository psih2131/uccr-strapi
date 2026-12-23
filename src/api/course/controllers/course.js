'use strict';

/**
 * course controller
 */

const { createCoreController } = require('@strapi/strapi').factories;

module.exports = createCoreController('api::course.course', ({ strapi }) => ({
  async alphabeticalIndex(ctx) {
    const direction = String(ctx.query?.direction || '').trim();
    const data = await strapi.service('api::course.course').alphabeticalIndex(direction);

    if (direction && !data.direction) {
      return ctx.notFound('Направление не найдено');
    }

    ctx.body = { data };
  },
}));
