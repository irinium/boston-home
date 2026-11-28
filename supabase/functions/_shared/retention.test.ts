import { deleteInactiveAccounts, type RetentionPorts } from './retention';

function ports(over: Partial<RetentionPorts> = {}): RetentionPorts & { deleted: string[] } {
  const deleted: string[] = [];
  return {
    deleted,
    dueAccounts: async () => ['a', 'b', 'c'],
    isStillDue: async () => true,
    deleteAccount: async (id) => {
      deleted.push(id);
    },
    log: jest.fn(),
    ...over,
  };
}

it('deletes every account that is still due', async () => {
  const p = ports();
  await expect(deleteInactiveAccounts(p)).resolves.toEqual({ deleted: 3, kept: 0, failed: 0 });
  expect(p.deleted).toEqual(['a', 'b', 'c']);
});

it('keeps an account that became active during the run', async () => {
  const p = ports({ isStillDue: async (id) => id !== 'b' });
  await expect(deleteInactiveAccounts(p)).resolves.toEqual({ deleted: 2, kept: 1, failed: 0 });
  expect(p.deleted).toEqual(['a', 'c']);
});

it('logs a failed deletion and carries on with the others', async () => {
  const log = jest.fn();
  const p = ports({
    log,
    deleteAccount: async (id) => {
      if (id === 'a') throw new Error('storage down');
    },
  });
  await expect(deleteInactiveAccounts(p)).resolves.toEqual({ deleted: 2, kept: 0, failed: 1 });
  expect(log).toHaveBeenCalledWith('retention delete failed', { userId: 'a', error: 'Error: storage down' });
});

it('passes the batch limit and does nothing when no account is due', async () => {
  const dueAccounts = jest.fn(async () => []);
  await expect(deleteInactiveAccounts(ports({ dueAccounts }), 10)).resolves.toEqual({ deleted: 0, kept: 0, failed: 0 });
  expect(dueAccounts).toHaveBeenCalledWith(10);
});

