'use strict';

module.exports = {
  routes: [
    {
      method: 'GET',
      path: '/courses/alphabetical-index',
      handler: 'course.alphabeticalIndex',
      config: {
        auth: false,
      },
    },
  ],
};
