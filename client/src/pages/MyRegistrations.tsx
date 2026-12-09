import { Anchor, Badge, Button, Card, Group, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiFetch, formatEventTime, type Registration } from '../api';
import { QueryState } from '../QueryState';

export function MyRegistrations() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['my-registrations'],
    queryFn: async () => (await apiFetch<{ registrations: Registration[] }>('/me/registrations')).registrations,
  });
  const cancel = useMutation({
    mutationFn: (registrationId: string) => apiFetch(`/registrations/${registrationId}`, { method: 'DELETE' }),
    onSuccess: () => notifications.show({ color: 'green', message: 'Your registration was canceled.' }),
    onError: (err) => notifications.show({ color: 'red', message: err.message }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['my-registrations'] }),
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: ['event'] }),
      ]),
  });

  return (
    <>
      <Title order={2} mb="md">
        My registrations
      </Title>
      <QueryState query={query} isEmpty={(r) => r.length === 0} empty="You haven't registered for anything yet.">
        {(registrations) => (
          <Stack>
            {registrations.map((r) => (
              <Card key={r.id} withBorder>
                <Group justify="space-between">
                  <div>
                    <Group gap="xs">
                      <Anchor component={Link} to={`/events/${r.event.id}`} fw={600}>
                        {r.event.title}
                      </Anchor>
                      {r.event.status === 'canceled' && <Badge color="red">Event canceled</Badge>}
                    </Group>
                    <Text size="sm">{formatEventTime(r.event.startAt, r.event.timeZone)}</Text>
                    <Text size="sm" c="dimmed">
                      {r.event.venue}
                    </Text>
                  </div>
                  {r.event.status !== 'canceled' && (
                    <Button
                      color="red"
                      variant="light"
                      onClick={() => cancel.mutate(r.id)}
                      loading={cancel.isPending && cancel.variables === r.id}
                    >
                      Cancel
                    </Button>
                  )}
                </Group>
              </Card>
            ))}
          </Stack>
        )}
      </QueryState>
    </>
  );
}
