import { AppShell, Burger, Button, Container, Group, Menu, Text, Title } from '@mantine/core';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { apiFetch, useMe, type Role } from './api';
import { Attendees } from './pages/Attendees';
import { EventDetail } from './pages/EventDetail';
import { EventEditor } from './pages/EventEditor';
import { EventList } from './pages/EventList';
import { Login } from './pages/Login';
import { QueryState } from './QueryState';
import { MyRegistrations } from './pages/MyRegistrations';
import { OrganizerDashboard } from './pages/OrganizerDashboard';

function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  // A server outage shows the error with Retry instead of bouncing to the login page.
  return (
    <QueryState query={useMe()}>
      {(user) =>
        !user ? <Navigate to="/login" replace /> : user.role !== role ? <Text py="xl">This page is only for {role}s.</Text> : <>{children}</>
      }
    </QueryState>
  );
}

function Header() {
  const me = useMe().data;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [opened, setOpened] = useState(false);

  const logout = async () => {
    setOpened(false);
    await apiFetch('/auth/logout', { method: 'POST' }).catch(() => undefined);
    queryClient.clear();
    navigate('/');
  };

  const navLinks =
    me?.role === 'attendee'
      ? [{ to: '/me', label: 'My registrations' }]
      : me?.role === 'organizer'
        ? [
            { to: '/organizer', label: 'Dashboard' },
            { to: '/organizer/events/new', label: 'New event' },
          ]
        : [];

  return (
    <Group h="100%" px={{ base: 'xs', sm: 'md' }} justify="space-between" wrap="nowrap">
      <Group gap="xs" wrap="nowrap">
        {navLinks.length > 0 && (
          <Menu opened={opened} onChange={setOpened} position="bottom-start">
            <Menu.Target>
              <Burger opened={opened} hiddenFrom="sm" size="sm" aria-label="Toggle navigation" />
            </Menu.Target>
            <Menu.Dropdown>
              {navLinks.map((item) => (
                <Menu.Item key={item.to} component={Link} to={item.to} onClick={() => setOpened(false)}>
                  {item.label}
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        )}
        <Link to="/" style={{ color: 'inherit', textDecoration: 'none' }} onClick={() => setOpened(false)}>
          <Title order={4} mr="sm">Events</Title>
        </Link>
        <Group gap={4} wrap="nowrap" visibleFrom="sm">
          {navLinks.map((item) => (
            <Button key={item.to} component={Link} to={item.to} variant="subtle">
              {item.label}
            </Button>
          ))}
        </Group>
      </Group>
      {me ? (
        <Group gap="sm" wrap="nowrap">
          <Text size="sm" c="dimmed" visibleFrom="md">
            {me.name} ({me.role})
          </Text>
          <Button variant="default" size="xs" onClick={logout}>
            Log out
          </Button>
        </Group>
      ) : (
        <Button component={Link} to="/login" size="xs">
          Log in
        </Button>
      )}
    </Group>
  );
}

export function App() {
  return (
    <AppShell header={{ height: 60 }} padding="md">
      <AppShell.Header>
        <Header />
      </AppShell.Header>
      <AppShell.Main>
        <Container size="lg">
          <Routes>
            <Route path="/" element={<EventList />} />
            <Route path="/events/:id" element={<EventDetail />} />
            <Route path="/login" element={<Login />} />
            <Route path="/me" element={<RequireRole role="attendee"><MyRegistrations /></RequireRole>} />
            <Route path="/organizer" element={<RequireRole role="organizer"><OrganizerDashboard /></RequireRole>} />
            <Route path="/organizer/events/new" element={<RequireRole role="organizer"><EventEditor /></RequireRole>} />
            <Route path="/organizer/events/:id/edit" element={<RequireRole role="organizer"><EventEditor /></RequireRole>} />
            <Route path="/organizer/events/:id/attendees" element={<RequireRole role="organizer"><Attendees /></RequireRole>} />
            <Route path="*" element={<Text py="xl">Page not found.</Text>} />
          </Routes>
        </Container>
      </AppShell.Main>
    </AppShell>
  );
}
