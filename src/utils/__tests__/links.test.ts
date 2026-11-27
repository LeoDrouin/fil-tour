import { hrefFromPath } from '../links';

describe('hrefFromPath', () => {
  it('opens the Write screen for a reply nudge', () => {
    expect(hrefFromPath('/reply/p123')).toEqual({ pathname: '/reply', params: { personId: 'p123', purpose: 'reply' } });
  });

  it('still opens people, dates and the brief, and ignores anything else', () => {
    expect(hrefFromPath('/person/p1')).toEqual({ pathname: '/person/[id]', params: { id: 'p1' } });
    expect(hrefFromPath('/date/d1')).toEqual({ pathname: '/date/[id]', params: { id: 'd1' } });
    expect(hrefFromPath('/brief')).toBe('/brief');
    expect(hrefFromPath('/somewhere')).toBeNull();
  });
});
