import { Badge, Button, Group, Table, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiFetch, formatEventTime, hasStarted, type EventItem } from '../api';
import { QueryState } from '../QueryState';

const STATUS_COLOR = { draft: 'yellow', published: 'green', canceled: 'red' } as const;

export function OrganizerDashboard() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['organizer-events'],
    queryFn: async () => (await apiFetch<{ events: EventItem[] }>('/organizer/events')).events,
  });
  const cancel = useMutation({
    mutationFn: (id: string) => apiFetch(`/events/${id}/cancel`, { method: 'POST' }),
    onSuccess: () => notifications.show({ color: 'green', message: 'Event canceled.' }),
    onError: (err) => notifications.show({ color: 'red', message: err.message }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['organizer-events'] }),
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: ['event'] }),
        queryClient.invalidateQueries({ queryKey: ['my-registrations'] }),
      ]),
  });

  return (
    <>
      <Group justify="space-between" mb="md">
        <Title order={2}>My events</Title>
        <Button component={Link} to="/organizer/events/new">
          New event
        </Button>
      </Group>
      <QueryState query={query} isEmpty={(e) => e.length === 0} empty="You haven't created any events yet.">
        {(events) => (
          <Table.ScrollContainer minWidth={900}>
            <Table striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Title</Table.Th>
                  <Table.Th miw={110}>Status</Table.Th>
                  <Table.Th>Starts</Table.Th>
                  <Table.Th>Capacity</Table.Th>
                  <Table.Th>Registered</Table.Th>
                  <Table.Th>Available</Table.Th>
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {events.map((e) => {
                  const editable = e.status === 'draft' || (e.status !== 'canceled' && !hasStarted(e));
                  return (
                    <Table.Tr key={e.id}>
                      <Table.Td>
                        <Link to={`/events/${e.id}`}>{e.title}</Link>
                      </Table.Td>
                      <Table.Td miw={110}>
                        <Badge color={STATUS_COLOR[e.status]}>{hasStarted(e) && e.status === 'published' ? 'past' : e.status}</Badge>
                      </Table.Td>
                      <Table.Td>{formatEventTime(e.startAt, e.timeZone)}</Table.Td>
                      <Table.Td>{e.capacity}</Table.Td>
                      <Table.Td>{e.activeRegistrationCount}</Table.Td>
                      <Table.Td>{e.placesRemaining}</Table.Td>
                      <Table.Td>
                        <Group gap="xs" wrap="nowrap">
                          {editable && (
                            <Button size="xs" variant="light" component={Link} to={`/organizer/events/${e.id}/edit`}>
                              Edit
                            </Button>
                          )}
                          <Button size="xs" variant="default" component={Link} to={`/organizer/events/${e.id}/attendees`}>
                            Attendees
                          </Button>
                          {editable && (
                            <Button
                              size="xs"
                              color="red"
                              variant="subtle"
                              loading={cancel.isPending && cancel.variables === e.id}
                              onClick={() => window.confirm('Cancel this event?') && cancel.mutate(e.id)}
                            >
                              Cancel
                            </Button>
                          )}
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </QueryState>
    </>
  );
}
