import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Field,
  Flex,
  NextLink,
  PageLink,
  Pagination,
  PreviousLink,
  Typography,
} from '@strapi/design-system';
import { Page, useFetchClient } from '@strapi/strapi/admin';

const PAGE_SIZE = 500;
const BATCH_PAUSE_MS = 700;

const toInput = (value) => (value == null ? '' : String(value));

const sleep = (ms) => new Promise((resolve) => {
  setTimeout(resolve, ms);
});

const scrollPageTop = () => {
  window.scrollTo({ top: 0 });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;

  let node = document.querySelector('[data-course-prices]');
  while (node) {
    if (node.scrollHeight > node.clientHeight + 8) {
      node.scrollTop = 0;
    }
    node = node.parentElement;
  }
};

const chunk = (list, size) => {
  const parts = [];
  for (let index = 0; index < list.length; index += size) {
    parts.push(list.slice(index, index + size));
  }
  return parts;
};

const HomePage = () => {
  const { get, post } = useFetchClient();

  const [directions, setDirections] = useState([]);
  const [directionId, setDirectionId] = useState('');
  const [courses, setCourses] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [total, setTotal] = useState(0);
  const [bulkOld, setBulkOld] = useState('');
  const [bulkNew, setBulkNew] = useState('');
  const [loadingDirections, setLoadingDirections] = useState(true);
  const [loadingCourses, setLoadingCourses] = useState(false);
  const [saving, setSaving] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const coursesRequest = useRef(0);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        setLoadingDirections(true);
        const { data } = await get('/course-prices/directions');
        if (cancelled) return;
        const list = data?.data || [];
        setDirections(list);
        if (list[0]?.documentId) setDirectionId(list[0].documentId);
      } catch (err) {
        if (!cancelled) setError(err?.response?.data?.error?.message || 'Не удалось загрузить направления');
      } finally {
        if (!cancelled) setLoadingDirections(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [get]);

  const loadCourses = useCallback(async (id, nextPage = 1) => {
    if (!id) {
      setCourses([]);
      setTotal(0);
      setPageCount(1);
      return;
    }

    const requestId = coursesRequest.current + 1;
    coursesRequest.current = requestId;
    setLoadingCourses(true);
    setError('');

    try {
      const { data } = await get(
        `/course-prices/courses?directionDocumentId=${encodeURIComponent(id)}&page=${encodeURIComponent(nextPage)}`,
      );
      if (coursesRequest.current !== requestId) return;
      const pagination = data?.meta?.pagination || {};
      setCourses(
        (data?.data || []).map((item) => ({
          documentId: item.documentId,
          title: item.title,
          default_price: toInput(item.default_price),
          old_price_rub: toInput(item.old_price_rub),
          initialDefault: toInput(item.default_price),
          initialOld: toInput(item.old_price_rub),
        })),
      );
      setTotal(pagination.total || 0);
      setPageCount(pagination.pageCount || 1);
      setPage(pagination.page || nextPage);
    } catch (err) {
      if (coursesRequest.current !== requestId) return;
      setCourses([]);
      setTotal(0);
      setPageCount(1);
      setError(err?.response?.data?.error?.message || 'Не удалось загрузить курсы');
    } finally {
      if (coursesRequest.current === requestId) {
        setLoadingCourses(false);
        requestAnimationFrame(scrollPageTop);
      }
    }
  }, [get]);

  useEffect(() => {
    loadCourses(directionId, page);
  }, [directionId, page, loadCourses]);

  const visibleCourses = useMemo(
    () => courses.map((item) => {
      const draft = drafts[item.documentId];
      if (!draft) return item;
      return {
        ...item,
        default_price: draft.default_price,
        old_price_rub: draft.old_price_rub,
      };
    }),
    [courses, drafts],
  );

  const changed = useMemo(() => Object.values(drafts), [drafts]);

  const onPriceChange = (documentId, field, value) => {
    const current = courses.find((item) => item.documentId === documentId);
    if (!current) return;

    setDrafts((list) => {
      const previous = list[documentId] || {
        documentId,
        default_price: current.default_price,
        old_price_rub: current.old_price_rub,
      };
      const next = { ...previous, [field]: value };
      const unchanged = next.default_price === current.initialDefault && next.old_price_rub === current.initialOld;

      if (unchanged) {
        const copy = { ...list };
        delete copy[documentId];
        return copy;
      }

      return { ...list, [documentId]: next };
    });
  };

  const onDirectionChange = (id) => {
    if (id === directionId) return;
    setDirectionId(id);
    setPage(1);
    setDrafts({});
    setNotice('');
  };

  const onSave = async () => {
    if (!changed.length || saving) return;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      const batches = chunk(changed, PAGE_SIZE);
      let updated = 0;

      for (let index = 0; index < batches.length; index += 1) {
        const { data } = await post('/course-prices/save', {
          updates: batches[index].map((item) => ({
            documentId: item.documentId,
            default_price: item.default_price,
            old_price_rub: item.old_price_rub,
          })),
        });
        updated += data?.data?.updated ?? batches[index].length;
        if (index < batches.length - 1) await sleep(BATCH_PAUSE_MS);
      }

      setDrafts({});
      setNotice(`Сохранено курсов: ${updated}`);
      await loadCourses(directionId, page);
    } catch (err) {
      setError(err?.response?.data?.error?.message || 'Не удалось сохранить цены');
    } finally {
      setSaving(false);
    }
  };

  const onApply = async () => {
    if (!directionId || applying) return;

    setApplying(true);
    setError('');
    setNotice('');

    try {
      let currentPage = 1;
      let updated = 0;
      let pages = 1;
      let totalCourses = total;

      while (currentPage <= pages) {
        const { data } = await post('/course-prices/apply', {
          directionDocumentId: directionId,
          default_price: bulkNew,
          old_price_rub: bulkOld,
          page: currentPage,
        });

        const result = data?.data || {};
        updated += result.updated ?? 0;
        pages = result.pageCount || 0;
        totalCourses = result.total ?? totalCourses;
        setNotice(`Обновление: пачка ${currentPage} из ${Math.max(pages, 1)}. Готово ${updated} из ${totalCourses}`);

        if (!pages || currentPage >= pages) break;
        currentPage += 1;
        await sleep(BATCH_PAUSE_MS);
      }

      setDrafts({});
      setNotice(`Цена обновлена у курсов: ${updated}`);
      await loadCourses(directionId, page);
    } catch (err) {
      setNotice('');
      setError(err?.response?.data?.error?.message || 'Не удалось обновить цены направления');
    } finally {
      setApplying(false);
    }
  };

  const from = total ? (page - 1) * PAGE_SIZE + 1 : 0;
  const to = Math.min(page * PAGE_SIZE, total);
  const busy = saving || applying || loadingCourses;

  return (
    <Page.Main>
      <Page.Title>Цены курсов</Page.Title>
      <Box padding={8} data-course-prices="">
        <Flex direction="column" alignItems="stretch" gap={6}>
          <Flex justifyContent="space-between" alignItems="center">
            <Typography variant="alpha">Цены курсов</Typography>
            <Button onClick={onSave} disabled={!changed.length || busy} loading={saving}>
              Сохранить
            </Button>
          </Flex>

          {error ? (
            <Alert closeLabel="Закрыть" variant="danger" onClose={() => setError('')}>
              {error}
            </Alert>
          ) : null}
          {notice ? (
            <Alert closeLabel="Закрыть" variant="success" onClose={() => setNotice('')}>
              {notice}
            </Alert>
          ) : null}

          <Flex gap={2} wrap="wrap">
            {loadingDirections ? <Typography>Загрузка направлений…</Typography> : null}
            {directions.map((item) => (
              <Button
                key={item.documentId}
                variant={item.documentId === directionId ? 'default' : 'tertiary'}
                onClick={() => onDirectionChange(item.documentId)}
                disabled={applying}
              >
                {item.title}
              </Button>
            ))}
          </Flex>

          <Flex gap={4} alignItems="flex-end" wrap="wrap">
            <Field.Root name="bulk-old">
              <Field.Label>Старая цена для всех</Field.Label>
              <Field.Input
                type="number"
                min={0}
                step={1}
                value={bulkOld}
                onChange={(event) => setBulkOld(event.target.value)}
              />
            </Field.Root>
            <Field.Root name="bulk-new">
              <Field.Label>Новая цена для всех</Field.Label>
              <Field.Input
                type="number"
                min={0}
                step={1}
                value={bulkNew}
                onChange={(event) => setBulkNew(event.target.value)}
              />
            </Field.Root>
            <Button
              variant="secondary"
              onClick={onApply}
              disabled={!directionId || applying || loadingCourses}
              loading={applying}
            >
              Обновить
            </Button>
          </Flex>

          {loadingCourses ? <Typography>Загрузка курсов…</Typography> : null}
          {!loadingCourses && directionId && !total ? (
            <Typography textColor="neutral600">В этом направлении нет опубликованных курсов</Typography>
          ) : null}
          {!loadingCourses && total ? (
            <Typography textColor="neutral600">
              Показано {from}–{to} из {total}
            </Typography>
          ) : null}

          <Flex direction="column" alignItems="stretch" gap={3}>
            {visibleCourses.map((course) => (
              <Flex key={course.documentId} gap={4} alignItems="flex-end" wrap="wrap">
                <Box style={{ flex: '1 1 240px' }}>
                  <Typography>{course.title}</Typography>
                </Box>
                <Field.Root name={`${course.documentId}-old`}>
                  <Field.Label>Старая цена</Field.Label>
                  <Field.Input
                    type="number"
                    min={0}
                    step={1}
                    value={course.old_price_rub}
                    onChange={(event) => onPriceChange(course.documentId, 'old_price_rub', event.target.value)}
                  />
                </Field.Root>
                <Field.Root name={`${course.documentId}-new`}>
                  <Field.Label>Новая цена</Field.Label>
                  <Field.Input
                    type="number"
                    min={0}
                    step={1}
                    value={course.default_price}
                    onChange={(event) => onPriceChange(course.documentId, 'default_price', event.target.value)}
                  />
                </Field.Root>
              </Flex>
            ))}
          </Flex>

          {pageCount > 1 ? (
            <Pagination activePage={page} pageCount={pageCount} label="Страницы курсов">
              <PreviousLink
                as="button"
                type="button"
                disabled={page <= 1 || busy}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                Назад
              </PreviousLink>
              {Array.from({ length: pageCount }, (_, index) => index + 1).map((number) => (
                <PageLink
                  key={number}
                  as="button"
                  type="button"
                  number={number}
                  disabled={busy}
                  onClick={() => setPage(number)}
                >
                  {number}
                </PageLink>
              ))}
              <NextLink
                as="button"
                type="button"
                disabled={page >= pageCount || busy}
                onClick={() => setPage((current) => Math.min(pageCount, current + 1))}
              >
                Вперёд
              </NextLink>
            </Pagination>
          ) : null}
        </Flex>
      </Box>
    </Page.Main>
  );
};

export default HomePage;
