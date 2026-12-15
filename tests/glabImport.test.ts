import { describe, expect, it } from 'vitest';
import { parseGlabConfigYaml } from '../electron/services/glabImport';

const SAMPLE_GLAB_YML = `
git_protocol: ssh
editor: vim
hosts:
    gitlab.com:
        token: glpat-abc123456
        api_host: gitlab.com
        api_protocol: https
        user: alice
    git.company.internal:
        token: oauth-access-token-xyz
        oauth2_refresh_token: oauth-refresh-xyz
        is_oauth2: true
        client_id: app-client-999
        api_host: git.company.internal:8443
        api_protocol: https
        subfolder: gitlab
        user: alice.corp
    empty.host.local:
        api_protocol: https
check_update: false
`;

describe('parseGlabConfigYaml', () => {
  it('parses multiple GitLab hosts with PAT and OAuth credentials', () => {
    const entries = parseGlabConfigYaml(SAMPLE_GLAB_YML, '/home/user/.config/glab-cli/config.yml');
    expect(entries).toHaveLength(3);

    expect(entries[0]).toMatchObject({
      host: 'gitlab.com',
      baseUrl: 'https://gitlab.com',
      user: 'alice',
      hasToken: true,
      isOAuth: false,
      token: 'glpat-abc123456',
    });

    expect(entries[1]).toMatchObject({
      host: 'git.company.internal',
      baseUrl: 'https://git.company.internal:8443/gitlab',
      user: 'alice.corp',
      hasToken: true,
      isOAuth: true,
      token: 'oauth-access-token-xyz',
      refreshToken: 'oauth-refresh-xyz',
      oauthClientId: 'app-client-999',
    });

    expect(entries[2]).toMatchObject({
      host: 'empty.host.local',
      baseUrl: 'https://empty.host.local',
      hasToken: false,
      isOAuth: false,
    });
  });
});
