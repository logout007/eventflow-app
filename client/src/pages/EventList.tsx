import { Badge, Card, Group, SimpleGrid, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiFetch, formatEventTime, type EventItem } from '../api';
import { QueryState } from '../QueryState';

export function PlacesBadge({ event }: { event: EventItem }) {
  return event.placesRemaining > 0 ? (
    <Badge variant="light" color="green" style={{ flexShrink: 0 }}>
      {event.placesRemaining} {event.placesRemaining === 1 ? 'place' : 'places'} left
    </Badge>
  ) : (
    <Badge color="gray" style={{ flexShrink: 0 }}>
      Full
    </Badge>
  );
}

export function EventList() {
  const query = useQuery({
    queryKey: ['events'],
    queryFn: async () => (await apiFetch<{ events: EventItem[] }>('/events')).events,
  });

  return (
    <>
      <Title order={2} mb="md">
        Upcoming events
      </Title>
      <QueryState query={query} isEmpty={(events) => events.length === 0} empty="No upcoming events yet.">
        {(events) => (
          <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }}>
            {events.map((e) => (
              <Card key={e.id} withBorder component={Link} to={`/events/${e.id}`}>
                <Group justify="space-between" align="start" mb="xs" wrap="nowrap">
                  <Text fw={600} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    {e.title}
                  </Text>
                  <PlacesBadge event={e} />
                </Group>
                <Text size="sm">{formatEventTime(e.startAt, e.timeZone)}</Text>
                <Text size="sm" c="dimmed">
                  {e.venue}
                </Text>
              </Card>
            ))}
          </SimpleGrid>
        )}
      </QueryState>
    </>
  );
}
