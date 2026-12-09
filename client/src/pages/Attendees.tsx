import { Anchor, Table, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router-dom';
import { apiFetch, formatEventTime } from '../api';
import { QueryState } from '../QueryState';

interface Attendee {
  name: string;
  email: string;
  registeredAt: string;
}

interface AttendeesResponse {
  attendees: Attendee[];
  timeZone: string;
  eventTitle: string;
}

export function Attendees() {
  const { id = '' } = useParams();
  const query = useQuery({
    queryKey: ['attendees', id],
    queryFn: () => apiFetch<AttendeesResponse>(`/organizer/events/${id}/attendees`),
  });

  return (
    <>
      <Anchor component={Link} to="/organizer" size="sm">
        ← Back to dashboard
      </Anchor>
      <Title order={2} my="md">
        {query.data ? `Attendees — ${query.data.eventTitle}` : 'Attendees'}
      </Title>
      <QueryState query={query} isEmpty={(d) => d.attendees.length === 0} empty="No registrations yet.">
        {(data) => (
          <Table.ScrollContainer minWidth={520}>
            <Table striped>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Name</Table.Th>
                  <Table.Th>Email</Table.Th>
                  <Table.Th>Registered at</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {data.attendees.map((a) => (
                  <Table.Tr key={a.email}>
                    <Table.Td>{a.name}</Table.Td>
                    <Table.Td>{a.email}</Table.Td>
                    <Table.Td>{formatEventTime(a.registeredAt, data.timeZone)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </QueryState>
    </>
  );
}
