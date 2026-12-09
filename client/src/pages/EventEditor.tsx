import { Alert, Button, Group, NumberInput, Paper, Select, SimpleGrid, Stack, Textarea, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ApiError, apiFetch, hasStarted, type EventItem } from '../api';
import { QueryState } from '../QueryState';

interface Form {
  title: string;
  description: string;
  venue: string;
  startLocal: string;
  timeZone: string;
  capacity: number | string;
  status: 'draft' | 'published';
}

const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

const emptyForm: Form = { title: '', description: '', venue: '', startLocal: '', timeZone: browserZone, capacity: 20, status: 'draft' };

function EventForm({ existing }: { existing?: EventItem }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Filled once on mount, so a background refetch never overwrites what the organizer is typing.
  const [form, setForm] = useState<Form>(() =>
    existing
      ? {
          title: existing.title,
          description: existing.description,
          venue: existing.venue,
          startLocal: existing.startLocal,
          timeZone: existing.timeZone,
          capacity: existing.capacity,
          status: existing.status === 'published' ? 'published' : 'draft',
        }
      : emptyForm,
  );

  // Intl's list omits some valid zones (e.g. Asia/Kolkata, UTC), so the current value is always included.
  const zones = useMemo(() => [...new Set([form.timeZone, ...Intl.supportedValuesOf('timeZone')])].filter(Boolean), [form.timeZone]);

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {
        title: form.title,
        description: form.description,
        venue: form.venue,
        startLocal: form.startLocal,
        timeZone: form.timeZone,
        capacity: typeof form.capacity === 'number' ? form.capacity : Number(form.capacity),
      };
      if (!existing) return apiFetch('/events', { method: 'POST', body: { ...body, status: form.status } });
      if (existing.status === 'draft' && form.status === 'published') body.status = 'published';
      return apiFetch(`/events/${existing.id}`, { method: 'PATCH', body });
    },
    onSuccess: async () => {
      notifications.show({ color: 'green', message: existing ? 'Event saved.' : 'Event created.' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['organizer-events'] }),
        queryClient.invalidateQueries({ queryKey: ['events'] }),
        existing ? queryClient.invalidateQueries({ queryKey: ['event', existing.id] }) : Promise.resolve(),
      ]);
      navigate('/organizer');
    },
  });

  const fieldErrors = save.error instanceof ApiError ? (save.error.fields ?? {}) : {};
  const set = <K extends keyof Form>(key: K) => (value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  const statusOptions = existing?.status === 'published'
    ? [{ value: 'published', label: 'Published' }]
    : [
        { value: 'draft', label: 'Draft' },
        { value: 'published', label: existing ? 'Publish' : 'Published' },
      ];

  const lockedReason =
    existing?.status === 'canceled'
      ? 'This event has been canceled and can no longer be edited.'
      : existing?.status === 'published' && hasStarted(existing)
        ? 'This event has already started and can no longer be edited.'
        : null;

  return (
    <Paper withBorder p="lg" maw={640}>
      <Title order={2} mb="md">
        {existing ? 'Edit event' : 'New event'}
      </Title>
      {lockedReason ? (
        <Stack>
          <Alert color="yellow">{lockedReason}</Alert>
          <Group justify="end">
            <Button variant="default" onClick={() => navigate('/organizer')}>
              Back
            </Button>
          </Group>
        </Stack>
      ) : (
        <form onSubmit={submit}>
          <Stack>
            {save.isError && <Alert color="red">{save.error.message}</Alert>}
            <TextInput label="Title" required value={form.title} onChange={(e) => set('title')(e.currentTarget.value)} error={fieldErrors.title} />
            <Textarea label="Description" required autosize minRows={3} value={form.description} onChange={(e) => set('description')(e.currentTarget.value)} error={fieldErrors.description} />
            <TextInput label="Venue" required value={form.venue} onChange={(e) => set('venue')(e.currentTarget.value)} error={fieldErrors.venue} />
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              <TextInput
                label="Starts (local time at the venue)"
                type="datetime-local"
                required
                value={form.startLocal}
                onChange={(e) => set('startLocal')(e.currentTarget.value)}
                error={fieldErrors.startLocal}
              />
              <Select
                label="Time zone"
                searchable
                required
                data={zones}
                value={form.timeZone}
                onChange={(v) => v && set('timeZone')(v)}
                error={fieldErrors.timeZone}
              />
            </SimpleGrid>
            <NumberInput label="Capacity" required min={1} value={form.capacity} onChange={set('capacity')} error={fieldErrors.capacity} />
            <Select
              label="Status"
              data={statusOptions}
              value={form.status}
              onChange={(v) => v && set('status')(v as Form['status'])}
              allowDeselect={false}
            />
            <Group justify="end">
              <Button variant="default" onClick={() => navigate('/organizer')}>
                Back
              </Button>
              <Button type="submit" loading={save.isPending}>
                {existing ? 'Save changes' : 'Create event'}
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </Paper>
  );
}

export function EventEditor() {
  const { id } = useParams();
  const query = useQuery({
    queryKey: ['event', id],
    queryFn: async () => (await apiFetch<{ event: EventItem }>(`/events/${id}`)).event,
    enabled: !!id,
  });
  if (!id) return <EventForm />;
  return <QueryState query={query}>{(event) => <EventForm key={event.id} existing={event} />}</QueryState>;
}
