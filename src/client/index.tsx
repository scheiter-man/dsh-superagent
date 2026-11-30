import type {} from '@deepseek-ai/dsh-client-ui-context-menu/client'
import type { SidebarPanelIconOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'
/** Browser plugin entry point registering the sidebar icon, main management panel, and Plugin Manager config view. */
import { useCallback, useEffect, useRef } from 'react'
import type { Context } from '@deepseek-ai/cordis'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type { PluginConfigViewProps } from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { openKnownSession, SessionNavigationError } from '../navigation.ts'
import { App } from './app.tsx'
import { PluginConfig, usePageForm } from './deployment.tsx'
import { en, zh } from './locales.ts'
import { panelBridge, type PanelBridge } from './panel-bridge.ts'
import { mountSidebarSections } from './sidebar-sections.tsx'
import { sidebarStore, type SidebarStore } from './sidebar-store.ts'
import { MENU_ICON, SidebarGlyph, SidebarIcon, SidebarRow, workspaceActions } from './sidebar.tsx'
import type { T } from './text.ts'

type ClientContext = Context & { sessions: ISessions }
const NS = 'dshSuperagent'
const PANEL_ID = 'dsh-superagent' as MainPanelId
const ENTRY = 'dsh-superagent'

/** Mounted panel wrapper; cancels any pending Session navigation when a new one starts or the panel unmounts. */
function Mounted({ ctx, t, bridge, sidebar }: { ctx: ClientContext; t: T; bridge: PanelBridge; sidebar: SidebarStore }) {
  const pending = useRef<AbortController>(undefined)
  useEffect(() => () => { pending.current?.abort() }, [])
  const openSession = useCallback(async (id: string) => {
    pending.current?.abort()
    const request = new AbortController(); pending.current = request
    try {
      await openKnownSession(ctx.sessions, id as SessionId, target => { ctx.uiWorkspace.openSession(target) }, request.signal)
    } catch (error) {
      if (error instanceof SessionNavigationError) throw new Error(t(error.code === 'not-ready' ? 'sessionListNotReady' : 'sessionNotListed'))
      throw error
    }
  }, [ctx, t])
  const form = usePageForm(ctx.get('configForms')?.get<Record<string, unknown>>(ENTRY))
  return <App t={t} openSession={openSession} deploymentForm={form} bridge={bridge} sidebar={sidebar} />
}

export const inject = ['slots', 'locale', 'sessions', 'uiWorkspace']
/** Registers the panel, sidebar icon, and Plugin Manager config view; `configForms` is optional (without it, machine settings are read-only). */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-superagent: dictionaries')
  const t = ctx.locale.bind(NS)
  const sidebar = sidebarStore()
  ctx.effect(() => sidebar.dispose)
  const bridge = panelBridge(() => ctx.get('layout')?.selectPanel(PANEL_ID))
  const openSession = (id: string, signal: AbortSignal) => openKnownSession(ctx.sessions, id as SessionId, target => ctx.uiWorkspace.openSession(target), signal)
  const openRouter = async (id: string) => {
    const { masterId } = await sidebar.openRouter(id)
    await openSession(masterId, AbortSignal.timeout(8000))
    void sidebar.refresh()
  }
  ctx.inject(['layout'], child => {
    if (child.get('workspaces')) {
      child.inject(['workspaces'], scope => scope.effect(() => mountSidebarSections({ store: sidebar, bridge, openRouter, openSession, t, workspaces: scope.workspaces.list, sessions: ctx.sessions.list })))
    } else child.effect(() => mountSidebarSections({ store: sidebar, bridge, openRouter, openSession, t }))
  })
  ctx.inject(['contextMenus', 'layout'], child => {
    child.slots.inject('contextMenu.icon', () => child.slots.register({ name: 'contextMenu.icon', key: MENU_ICON }, () => <SidebarGlyph />))
    child.effect(() => child.contextMenus.register({ id: MENU_ICON, target: 'workspace', order: 250,
      observe: () => [sidebar], resolve: ({ path, displayTitle }) => workspaceActions(sidebar.getSnapshot(), path, displayTitle, bridge, openRouter, t) }))
  })
  const ambient = ['sidebar.session.row.leading', 'sidebar.session.row.trailing', 'sidebar.session.row.hover'] as const
  for (const [index, name] of ambient.entries()) ctx.slots.inject(name, () => ctx.slots.register({ name, id: ENTRY, order: 350 },
    ({ sessionId }: { sessionId: string }) => <SidebarRow sessionId={sessionId} store={sidebar} bridge={bridge} t={t} place={(['leading', 'trailing', 'hover'] as const)[index]!} />))
  ctx.inject(['layout'], child => {
    child.slots.inject('sidebar.workspaces.session.row.action', () => child.slots.register({ name: 'sidebar.workspaces.session.row.action', id: ENTRY, order: 350 },
      ({ sessionId }: { sessionId: string }) => <SidebarRow sessionId={sessionId} store={sidebar} bridge={bridge} t={t} place="action" />))
    child.slots.inject('sidebar.workspaces.session.menu.item', () => child.slots.register({ name: 'sidebar.workspaces.session.menu.item', id: ENTRY, order: 350 },
      ({ sessionId, useMenuOpenState }: { sessionId: string; useMenuOpenState: () => readonly [boolean, (open: boolean) => void] }) => {
        const [, setOpen] = useMenuOpenState()
        return <SidebarRow sessionId={sessionId} store={sidebar} bridge={bridge} t={t} place="menu" dismiss={() => setOpen(false)} />
      }))
  })
  ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL_ID, locale: NS, inject: () => ({}) },
    (props: { t: T }) => <Mounted ctx={ctx} t={props.t} bridge={bridge} sidebar={sidebar} />))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id: PANEL_ID, order: 10, label: () => t('panel'), locale: NS }, ({ size }: SidebarPanelIconOwnerProps) => <SidebarIcon store={sidebar} size={size} />))
  ctx.slots.inject('plugins.row.config', () => ctx.slots.register({ name: 'plugins.row.config', key: `${ENTRY}#${ENTRY}`, locale: NS },
    (props: PluginConfigViewProps & { t: T }) => <PluginConfig t={props.t} view={props.view} form={props.form} />))
}
