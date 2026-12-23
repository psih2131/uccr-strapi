'use strict';

/**
 * course service
 */

const { createCoreService } = require('@strapi/strapi').factories;

const COURSE_UID = 'api::course.course';
const DIRECTION_UID = 'api::direction.direction';
const PAGE_SIZE = 500;

async function findAllPublished(strapi, uid, params) {
  const items = [];
  let start = 0;

  while (start < 50000) {
    const batch = await strapi.documents(uid).findMany({
      ...params,
      status: 'published',
      start,
      limit: PAGE_SIZE,
    });
    const list = Array.isArray(batch) ? batch : [];
    items.push(...list);
    if (list.length < PAGE_SIZE) break;
    start += PAGE_SIZE;
  }

  return items;
}

module.exports = createCoreService(COURSE_UID, ({ strapi }) => ({
  async alphabeticalIndex() {
    const [directions, courses] = await Promise.all([
      findAllPublished(strapi, DIRECTION_UID, {
        fields: ['title', 'slug'],
        sort: 'title:asc',
      }),
      findAllPublished(strapi, COURSE_UID, {
        fields: ['title', 'slug'],
        populate: {
          direction: {
            fields: ['slug'],
          },
        },
        sort: 'title:asc',
      }),
    ]);

    const coursesByDirection = new Map();

    for (const course of courses) {
      const title = String(course?.title || '').trim();
      const slug = String(course?.slug || '').trim();
      const directionSlug = String(course?.direction?.slug || '').trim();
      if (!title || !slug || !directionSlug) continue;

      if (!coursesByDirection.has(directionSlug)) {
        coursesByDirection.set(directionSlug, []);
      }

      coursesByDirection.get(directionSlug).push({ title, slug });
    }

    return directions
      .filter((direction) => direction?.slug && direction?.title)
      .map((direction) => ({
        slug: direction.slug,
        title: direction.title,
        courses: coursesByDirection.get(direction.slug) || [],
      }));
  },
}));
