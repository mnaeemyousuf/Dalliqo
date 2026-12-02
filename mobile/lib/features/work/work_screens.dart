import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/l10n/app_localizations.dart';
import '../../core/widgets/app_widgets.dart';
import '../auth/auth_controller.dart';
import '../more/online_kit.dart';

/// Tasks and approvals on the phone (online; the server applies every permission).

const _priorities = ['LOW', 'MEDIUM', 'HIGH', 'URGENT'];

ChipTone _priorityTone(String p) => switch (p) { 'URGENT' => ChipTone.red, 'HIGH' => ChipTone.amber, 'MEDIUM' => ChipTone.blue, _ => ChipTone.grey };
ChipTone _approvalTone(String s) => switch (s) { 'APPROVED' => ChipTone.green, 'REJECTED' => ChipTone.red, 'PENDING' => ChipTone.amber, _ => ChipTone.grey };

class TasksScreen extends ConsumerStatefulWidget {
  const TasksScreen({super.key});
  @override
  ConsumerState<TasksScreen> createState() => _TasksState();
}

class _TasksState extends ConsumerState<TasksScreen> {
  int _v = 0;
  bool _overdue = false;

  Future<void> _add() async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: l.t('ops.task.new'), fields: [
      FormFieldSpec('title', l.t('ops.task.titleField'), required: true),
      FormFieldSpec('description', l.t('ops.description'), kind: FieldKind.multiline),
      FormFieldSpec('dueAt', l.t('ops.task.due'), kind: FieldKind.date),
      FormFieldSpec('priority', l.t('ops.task.priority'), kind: FieldKind.select, initial: 'MEDIUM', options: {for (final p in _priorities) p: l.t('ops.priority.$p')}),
    ]);
    if (f == null || !mounted) return;
    if (await runAction(context, () => apiOf(ref).post<Object?>('/tasks', f), done: l.t('common.changesSaved'))) setState(() => _v++);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    return Scaffold(
      appBar: AppBar(title: Text(l.t('ops.task.title')), actions: [
        IconButton(
          tooltip: l.t('ops.task.overdueOnly'),
          icon: Icon(_overdue ? Icons.alarm_on_rounded : Icons.alarm_rounded),
          onPressed: () => setState(() {
            _overdue = !_overdue;
            _v++;
          }),
        ),
      ]),
      floatingActionButton: FloatingActionButton(onPressed: _add, child: const Icon(Icons.add)),
      body: OnlineView<List<Json>>(
        key: ValueKey(_v),
        load: () async => listOf(await apiOf(ref).get<List<dynamic>>('/tasks', query: {'scope': 'mine', 'limit': 100, if (_overdue) 'overdue': true})),
        builder: (context, tasks, reload) => ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 96), children: [
          if (tasks.isEmpty) AppEmptyState(title: l.t('ops.task.empty'), icon: Icons.task_alt_rounded),
          for (final t in tasks)
            Card(
              margin: const EdgeInsets.only(bottom: 8),
              child: ListTile(
                leading: IconButton(
                  tooltip: l.t('ops.task.markDone'),
                  icon: const Icon(Icons.check_circle_outline_rounded),
                  onPressed: () async {
                    if (await runAction(context, () => apiOf(ref).post<Object?>('/tasks/${t['_id']}/complete'), done: l.t('ops.task.done'))) reload();
                  },
                ),
                title: Text(str(t['title'])),
                subtitle: Text([
                  if (t['dueAt'] != null) day(context, t['dueAt']),
                  if (mapOf(t['link'])['label'] != null) str(mapOf(t['link'])['label']),
                ].join(' · ')),
                trailing: AppChip(l.t('ops.priority.${str(t['priority'])}'), tone: _priorityTone(str(t['priority']))),
              ),
            ),
        ]),
      ),
    );
  }
}

class ApprovalsScreen extends ConsumerStatefulWidget {
  const ApprovalsScreen({super.key});
  @override
  ConsumerState<ApprovalsScreen> createState() => _ApprovalsState();
}

class _ApprovalsState extends ConsumerState<ApprovalsScreen> {
  int _v = 0;

  Future<void> _decide(Json a, String decision) async {
    final l = context.l10n;
    final f = await showFormSheet(context, title: decision == 'APPROVED' ? l.t('ops.approval.approve') : l.t('ops.approval.reject'), note: str(a['title']), fields: [
      FormFieldSpec('note', l.t('ops.approval.note'), kind: FieldKind.multiline),
    ]);
    if (f == null || !mounted) return;
    if (await runAction(context, () => apiOf(ref).post<Object?>('/approvals/${a['_id']}/decide', {'decision': decision, 'note': f['note']}))) setState(() => _v++);
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l10n;
    final auth = ref.watch(authProvider);
    final canDecide = auth.can('approvals:decide');
    return DefaultTabController(
      length: canDecide ? 2 : 1,
      child: Scaffold(
        appBar: AppBar(
          title: Text(l.t('ops.approval.title')),
          bottom: TabBar(tabs: [if (canDecide) Tab(text: l.t('ops.approval.toDecide')), Tab(text: l.t('ops.approval.mine'))]),
        ),
        body: TabBarView(children: [
          if (canDecide) _list('to_decide', canDecide, auth.userId),
          _list('mine', false, auth.userId),
        ]),
      ),
    );
  }

  Widget _list(String scope, bool decide, String? me) {
    final l = context.l10n;
    return OnlineView<List<Json>>(
      key: ValueKey('$scope$_v'),
      load: () async => listOf(await apiOf(ref).get<List<dynamic>>('/approvals', query: {'scope': scope, 'limit': 100})),
      builder: (context, rows, _) => ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 32), children: [
        if (rows.isEmpty) AppEmptyState(title: l.t('ops.approval.empty'), icon: Icons.verified_outlined),
        for (final a in rows)
          Card(
            margin: const EdgeInsets.only(bottom: 8),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(str(a['title']), style: const TextStyle(fontWeight: FontWeight.w700))),
                  AppChip(l.t('ops.approvalStatus.${str(a['status'])}'), tone: _approvalTone(str(a['status']))),
                ]),
                const SizedBox(height: 4),
                Text([
                  l.t('ops.approvalKind.${str(a['kind'])}'),
                  if (a['amount'] != null) money(context, a['amount']),
                  l.t('ops.approval.progress', {'n': listOf(a['decisions']).where((d) => d['decision'] == 'APPROVED').length, 'of': a['requiredApprovals']}),
                ].join(' · '), style: Theme.of(context).textTheme.bodySmall),
                if (decide && str(a['status']) == 'PENDING')
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                      TextButton(onPressed: () => _decide(a, 'REJECTED'), child: Text(l.t('ops.approval.reject'))),
                      const SizedBox(width: 8),
                      FilledButton(onPressed: () => _decide(a, 'APPROVED'), child: Text(l.t('ops.approval.approve'))),
                    ]),
                  ),
              ]),
            ),
          ),
      ]),
    );
  }
}
