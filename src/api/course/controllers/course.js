'use strict';

/**
 * course controller
 */

const { createCoreController } = require('@strapi/strapi').factories;

module.exports = createCoreController('api::course.course', ({ strapi }) => ({
  async alphabeticalIndex(ctx) {
    const data = await strapi.service('api::course.course').alphabeticalIndex();
    ctx.body = { data };
  },
}));
