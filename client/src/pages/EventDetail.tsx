import { Alert, Anchor, Badge, Button, Group, Paper, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { apiFetch, formatEventTime, hasStarted, useMe, type EventItem } from '../api';
import { QueryState } from '../QueryState';
import { PlacesBadge } from './EventList';

function useRegistrationMutation(eventId: string, run: () => Promise<unknown>, success: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSuccess: () => notifications.show({ color: 'green', message: success }),
    onError: (err) => notifications.show({ color: 'red', message: err.message }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['event', eventId] }),
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        queryClient.invalidateQueries({ queryKey: ['my-registrations'] }),
      ]),
  });
}

function RegistrationAction({ event }: { event: EventItem }) {
  const me = useMe().data;
  const register = useRegistrationMutation(
    event.id,
    () => apiFetch(`/events/${event.id}/registrations`, { method: 'POST' }),
    "You're registered!",
  );
  const cancel = useRegistrationMutation(
    event.id,
    () => apiFetch(`/registrations/${event.myRegistration!.id}`, { method: 'DELETE' }),
    'Your registration was canceled.',
  );

  const started = hasStarted(event);
  const reason = event.status === 'canceled' ? 'Event canceled' : started ? 'Event has started' : event.placesRemaining === 0 ? 'Event is full' : null;

  if (!me) {
    if (reason) return <Button disabled>{reason}</Button>;
    return (
      <Button component={Link} to="/login" variant="light">
        Log in to register
      </Button>
    );
  }
  if (me.role !== 'attendee') return null;
  if (event.status === 'canceled' && event.myRegistration) {
    return (
      <Alert color="red" variant="light">
        This event has been canceled. Your registration is no longer active.
      </Alert>
    );
  }

  if (event.myRegistration?.status === 'active') {
    return (
      <Button color="red" variant="light" onClick={() => cancel.mutate()} loading={cancel.isPending} disabled={started}>
        Cancel registration
      </Button>
    );
  }
  return (
    <Button onClick={() => register.mutate()} loading={register.isPending} disabled={!!reason}>
      {reason ?? 'Register'}
    </Button>
  );
}

export function EventDetail() {
  const { id = '' } = useParams();
  const query = useQuery({
    queryKey: ['event', id],
    queryFn: async () => (await apiFetch<{ event: EventItem }>(`/events/${id}`)).event,
  });

  return (
    <Stack gap="sm">
      <Anchor component={Link} to="/" size="sm">
        ← Back to events
      </Anchor>
      <QueryState query={query}>
        {(event) => (
          <Paper withBorder p="lg">
            <Group justify="space-between" align="start">
              <Title order={2}>{event.title}</Title>
              <Group gap="xs">
                {event.status === 'draft' && <Badge color="yellow">Draft</Badge>}
                {event.status === 'canceled' && <Badge color="red">Canceled</Badge>}
                {event.status === 'published' && <PlacesBadge event={event} />}
              </Group>
            </Group>
            <Stack gap={4} my="md">
              <Text>
                <b>When:</b> {formatEventTime(event.startAt, event.timeZone)}
              </Text>
              <Text>
                <b>Where:</b> {event.venue}
              </Text>
              <Text>
                <b>Capacity:</b> {event.capacity}
                {event.status !== 'canceled' && ` (${event.placesRemaining} remaining)`}
              </Text>
            </Stack>
            <Text mb="lg" style={{ whiteSpace: 'pre-wrap' }}>
              {event.description}
            </Text>
            <RegistrationAction event={event} />
          </Paper>
        )}
      </QueryState>
    </Stack>
  );
}
