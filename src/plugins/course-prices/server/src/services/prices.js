'use strict';

const COURSE_UID = 'api::course.course';
const DIRECTION_UID = 'api::direction.direction';
const PAGE_SIZE = 500;

function parsePage(value) {
  const page = Number(value);
  if (!Number.isInteger(page) || page < 1) return 1;
  return page;
}

function directionFilter(directionDocumentId) {
  return {
    direction: {
      documentId: { $eq: directionDocumentId },
    },
  };
}

function isEmptyPrice(value) {
  return value == null || String(value).trim() === '';
}

function parsePrice(value, label) {
  if (isEmptyPrice(value)) return null;
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;

  const text = String(value).trim();
  if (!/^\d+$/.test(text)) {
    throw new Error(`${label} должна быть целым числом от 0`);
  }

  return Number(text);
}

async function writePrices(strapi, documentId, prices) {
  const data = {};
  if (Object.prototype.hasOwnProperty.call(prices, 'default_price')) {
    data.default_price = prices.default_price;
  }
  if (Object.prototype.hasOwnProperty.call(prices, 'old_price_rub')) {
    data.old_price_rub = prices.old_price_rub;
  }
  if (!Object.keys(data).length) return;

  await strapi.documents(COURSE_UID).update({
    documentId,
    data,
    status: 'published',
  });

  await strapi.documents(COURSE_UID).update({
    documentId,
    data,
    status: 'draft',
  });
}

async function countCoursesOfDirection(strapi, directionDocumentId) {
  return strapi.documents(COURSE_UID).count({
    filters: directionFilter(directionDocumentId),
    status: 'published',
  });
}

async function coursesPage(strapi, directionDocumentId, page) {
  const items = await strapi.documents(COURSE_UID).findMany({
    filters: directionFilter(directionDocumentId),
    fields: ['title', 'default_price', 'old_price_rub'],
    sort: 'title:asc',
    status: 'published',
    start: (page - 1) * PAGE_SIZE,
    limit: PAGE_SIZE,
  });

  return items || [];
}

function mapCourse(item) {
  return {
    documentId: item.documentId,
    title: item.title || '',
    default_price: item.default_price ?? null,
    old_price_rub: item.old_price_rub ?? null,
  };
}

module.exports = ({ strapi }) => ({
  async listDirections() {
    const items = await strapi.documents(DIRECTION_UID).findMany({
      fields: ['title', 'slug'],
      sort: 'title:asc',
      status: 'published',
      limit: 100,
    });

    return (items || []).map((item) => ({
      documentId: item.documentId,
      title: item.title,
      slug: item.slug,
    }));
  },

  async listCourses(directionDocumentId, pageValue) {
    if (!directionDocumentId) {
      throw new Error('Не выбрано направление');
    }

    const total = await countCoursesOfDirection(strapi, directionDocumentId);
    const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE) || 1);
    const page = Math.min(parsePage(pageValue), pageCount);
    const items = total ? await coursesPage(strapi, directionDocumentId, page) : [];

    return {
      data: items.map(mapCourse),
      meta: {
        pagination: {
          page,
          pageSize: PAGE_SIZE,
          pageCount: total ? pageCount : 1,
          total,
        },
      },
    };
  },

  async saveChanges(updates) {
    if (!Array.isArray(updates) || !updates.length) {
      return { updated: 0 };
    }

    let updated = 0;

    for (const item of updates) {
      if (!item?.documentId) {
        throw new Error('Не указан курс');
      }

      await writePrices(strapi, item.documentId, {
        default_price: parsePrice(item.default_price, 'Новая цена'),
        old_price_rub: parsePrice(item.old_price_rub, 'Старая цена'),
      });
      updated += 1;
    }

    return { updated };
  },

  async applyToDirection({ directionDocumentId, default_price, old_price_rub, page: pageValue }) {
    if (!directionDocumentId) {
      throw new Error('Не выбрано направление');
    }

    const prices = {
      default_price: parsePrice(default_price, 'Новая цена'),
      old_price_rub: parsePrice(old_price_rub, 'Старая цена'),
    };

    const total = await countCoursesOfDirection(strapi, directionDocumentId);
    const pageCount = total ? Math.ceil(total / PAGE_SIZE) : 0;
    const page = parsePage(pageValue);

    if (!total || page > pageCount) {
      return { updated: 0, page, pageCount, pageSize: PAGE_SIZE, total };
    }

    const courses = await coursesPage(strapi, directionDocumentId, page);

    for (const course of courses) {
      await writePrices(strapi, course.documentId, prices);
    }

    return {
      updated: courses.length,
      page,
      pageCount,
      pageSize: PAGE_SIZE,
      total,
    };
  },
});
