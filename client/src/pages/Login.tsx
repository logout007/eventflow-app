import { Alert, Button, Code, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, type User } from '../api';

const DEMO_ACCOUNTS = [
  'organizer1@example.com',
  'organizer2@example.com',
  'attendee1@example.com',
  'attendee2@example.com',
  'attendee3@example.com',
];

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const login = useMutation({
    mutationFn: () => apiFetch<{ user: User }>('/auth/login', { method: 'POST', body: { email, password } }),
    onSuccess: ({ user }) => {
      queryClient.clear();
      queryClient.setQueryData(['me'], user);
      navigate(user.role === 'organizer' ? '/organizer' : '/');
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    login.mutate();
  };

  return (
    <Paper maw={420} mx="auto" mt="xl" p="lg" withBorder>
      <Title order={3} mb="md">
        Log in
      </Title>
      <form onSubmit={submit}>
        <Stack>
          {login.isError && <Alert color="red">{login.error.message}</Alert>}
          <TextInput label="Email" type="email" required value={email} onChange={(e) => setEmail(e.currentTarget.value)} />
          <PasswordInput label="Password" required value={password} onChange={(e) => setPassword(e.currentTarget.value)} />
          <Button type="submit" loading={login.isPending}>
            Log in
          </Button>
        </Stack>
      </form>
      <Text size="sm" c="dimmed" mt="lg">
        Demo accounts (password <Code>password123</Code>):
      </Text>
      <Stack gap={4} mt={4}>
        {DEMO_ACCOUNTS.map((a) => (
          <Button key={a} variant="subtle" size="compact-sm" justify="start" onClick={() => { setEmail(a); setPassword('password123'); }}>
            {a}
          </Button>
        ))}
      </Stack>
    </Paper>
  );
}
