import {
  effectiveAccess,
  getOverrideState,
  groupBySection,
  sectionOf,
  setOverrideState,
  splitObsolete
} from './overrides';

describe('override di permesso', () => {
  it('legge lo stato: concesso, negato, automatico', () => {
    expect(getOverrideState(['game:chat:send'], 'game:chat:send')).toBe('grant');
    expect(getOverrideState(['-game:chat:send'], 'game:chat:send')).toBe('deny');
    expect(getOverrideState([], 'game:chat:send')).toBe('auto');
  });

  it('cambiando stato non lascia mai la voce vecchia (concesso e negato insieme)', () => {
    expect(setOverrideState(['x', '-a'], 'a', 'grant')).toEqual(['x', 'a']);
    expect(setOverrideState(['x', 'a'], 'a', 'deny')).toEqual(['x', '-a']);
    expect(setOverrideState(['x', 'a'], 'a', 'auto')).toEqual(['x']);
  });

  it('dice a parole cosa succede: il gestore vince, poi la negazione, poi la concessione, poi il ruolo', () => {
    const roleGrants = new Set(['p']);
    expect(effectiveAccess({ permission: 'p', roleGrants, overrides: ['-p'], isGestore: true })).toBe('gestore');
    expect(effectiveAccess({ permission: 'p', roleGrants, overrides: ['-p'], isGestore: false })).toBe('denied');
    expect(effectiveAccess({ permission: 'q', roleGrants, overrides: ['q'], isGestore: false })).toBe('granted');
    expect(effectiveAccess({ permission: 'p', roleGrants, overrides: [], isGestore: false })).toBe('role');
    expect(effectiveAccess({ permission: 'q', roleGrants, overrides: [], isGestore: false })).toBe('none');
  });

  it('i nomi vecchi del pannello risultano obsoleti, il jolly solo se ammesso', () => {
    const known = new Set(['game:chat:send']);
    expect(splitObsolete(['chat.send', '-game:chat:send', 'game:*'], known, true)).toEqual({
      valid: ['-game:chat:send', 'game:*'],
      obsolete: ['chat.send']
    });
    expect(splitObsolete(['game:*'], known, false).obsolete).toEqual(['game:*']);
  });

  it('raggruppa per sezione nei due formati', () => {
    expect(sectionOf('game:chat:send')).toBe('chat');
    expect(sectionOf('characters.detail.read')).toBe('characters');
    expect(groupBySection(['game:chat:send', 'game:character:read', 'game:chat:read'])).toEqual([
      { section: 'character', items: ['game:character:read'] },
      { section: 'chat', items: ['game:chat:read', 'game:chat:send'] }
    ]);
  });
});
