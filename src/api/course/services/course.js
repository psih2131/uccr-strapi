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
  async alphabeticalIndex(directionSlug = '') {
    const directions = await findAllPublished(strapi, DIRECTION_UID, {
      fields: ['title', 'slug'],
      sort: 'title:asc',
    });

    const list = directions
      .filter((direction) => direction?.slug && direction?.title)
      .map((direction) => ({
        slug: direction.slug,
        title: direction.title,
      }));

    const requestedSlug = String(directionSlug || '').trim();
    const selected = requestedSlug
      ? list.find((direction) => direction.slug === requestedSlug) || null
      : list[0] || null;

    if (!selected) {
      return {
        directions: list,
        direction: null,
      };
    }

    const courses = await findAllPublished(strapi, COURSE_UID, {
      filters: {
        direction: {
          slug: { $eq: selected.slug },
        },
      },
      fields: ['title', 'slug'],
      sort: 'title:asc',
    });

    return {
      directions: list,
      direction: {
        slug: selected.slug,
        title: selected.title,
        courses: courses
          .map((course) => ({
            title: String(course?.title || '').trim(),
            slug: String(course?.slug || '').trim(),
          }))
          .filter((course) => course.title && course.slug),
      },
    };
  },
}));
