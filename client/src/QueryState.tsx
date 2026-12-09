import { Alert, Button, Center, Loader, Text } from '@mantine/core';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';

interface Props<T> {
  query: UseQueryResult<T>;
  isEmpty?: (data: T) => boolean;
  empty?: string;
  children: (data: T) => ReactNode;
}

/** One place for the loading, error and empty states of a query. */
export function QueryState<T>({ query, isEmpty, empty, children }: Props<T>) {
  if (query.isPending) {
    return (
      <Center py="xl">
        <Loader />
      </Center>
    );
  }
  if (query.isError) {
    return (
      <Alert color="red" title="Couldn't load this" my="md">
        <Text size="sm" mb="sm">
          {query.error.message}
        </Text>
        <Button size="xs" variant="light" color="red" onClick={() => query.refetch()} loading={query.isFetching}>
          Retry
        </Button>
      </Alert>
    );
  }
  if (isEmpty?.(query.data)) {
    return (
      <Text c="dimmed" py="xl" ta="center">
        {empty}
      </Text>
    );
  }
  return <>{children(query.data)}</>;
}
