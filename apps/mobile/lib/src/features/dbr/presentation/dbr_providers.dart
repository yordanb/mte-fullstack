import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:mte_data_center/src/core/auth/auth_notifier.dart';
import 'package:mte_data_center/src/core/network/dio_client.dart' show apiMessage;
import 'package:mte_data_center/src/core/utils/date_fmt.dart';

import '../data/dbr_api.dart';
import '../domain/dbr_models.dart';

const int dbrPageSize = 20;

/// Filter DBR meniru DbrPage web: default 30 hari terakhir (todayLocal(30)),
/// CN uppercase, code (+__EMPTY__ = Code kosong). hideContinue = filter
/// client-side, TIDAK dikirim ke server (Pages.tsx:269). prefix = filter
/// cepat prefix CN (web ce41a49): 'WP' = Pumping, 'TL' = Lighting (CN diawali
/// TL), '' = tanpa filter prefix. prefix bisa digabung dengan code & trouble
/// (search kata di deskripsi Trouble, server-side ILIKE).
class DbrFilter {
  final String dateFrom;
  final String dateTo;
  final String cn;
  final String code;
  final String trouble;
  final int page;
  final bool hideContinue;
  final String prefix;

  const DbrFilter({
    required this.dateFrom,
    required this.dateTo,
    this.cn = '',
    this.code = '',
    this.trouble = '',
    this.page = 1,
    this.hideContinue = false,
    this.prefix = '',
  });

  /// Toggle "Pumping" aktif (prefix WP) — dipertahankan demi API lama.
  bool get pumping => prefix == 'WP';

  /// Toggle "TL" aktif (prefix TL = kategori Lighting).
  bool get tl => prefix == 'TL';

  DbrFilter copyWith({
    String? dateFrom,
    String? dateTo,
    String? cn,
    String? code,
    String? trouble,
    int? page,
    bool? hideContinue,
    String? prefix,
  }) =>
      DbrFilter(
        dateFrom: dateFrom ?? this.dateFrom,
        dateTo: dateTo ?? this.dateTo,
        cn: cn ?? this.cn,
        code: code ?? this.code,
        trouble: trouble ?? this.trouble,
        page: page ?? this.page,
        hideContinue: hideContinue ?? this.hideContinue,
        prefix: prefix ?? this.prefix,
      );
}

class DbrFilterNotifier extends Notifier<DbrFilter> {
  @override
  DbrFilter build() {
    final now = DateTime.now();
    return DbrFilter(
      dateFrom: toApiDate(now.subtract(const Duration(days: 30))),
      dateTo: toApiDate(now),
    );
  }

  void apply({
    String? dateFrom,
    String? dateTo,
    String? cn,
    String? code,
    String? trouble,
  }) {
    state = state.copyWith(
      dateFrom: dateFrom,
      dateTo: dateTo,
      cn: cn?.toUpperCase(),
      code: code,
      trouble: trouble?.trim(),
      page: 1,
    );
  }

  void setPage(int p) => state = state.copyWith(page: p);
  void setHideContinue(bool v) => state = state.copyWith(hideContinue: v);

  /// Toggle "Pumping" (web ce41a49): prefix=WP. Bisa digabung Code & Search.
  void setPumping(bool v) => setPrefix(v ? 'WP' : '');

  /// Toggle "TL" (kategori Lighting, C/N diawali TL): prefix=TL.
  void setTl(bool v) => setPrefix(v ? 'TL' : '');

  /// Filter cepat prefix C/N: mengganti prefix lain (saling eksklusif).
  /// Klik ulang prefix yang sama = matikan. Code & Search tidak diubah.
  void setPrefix(String v) {
    final off = state.prefix == v;
    state = state.copyWith(
      prefix: off ? '' : v,
      page: 1,
    );
  }
}

final dbrFilterProvider = NotifierProvider<DbrFilterNotifier, DbrFilter>(DbrFilterNotifier.new);

final dbrRecordsProvider = FutureProvider<DbrPageResult>((ref) async {
  final f = ref.watch(dbrFilterProvider);
  final api = ref.watch(dbrApiProvider);
  try {
    return await api.records(
      dateFrom: f.dateFrom.isEmpty ? null : f.dateFrom,
      dateTo: f.dateTo.isEmpty ? null : f.dateTo,
      cn: f.cn.isEmpty ? null : f.cn,
      code: f.code.isEmpty ? null : f.code,
      prefix: f.prefix.isEmpty ? null : f.prefix,
      trouble: f.trouble.isEmpty ? null : f.trouble,
      page: f.page,
      pageSize: dbrPageSize,
    );
  } on DioException catch (e) {
    if (e.response?.statusCode == 401) {
      await ref.read(authProvider.notifier).forceLogout();
    }
    throw apiMessage(e);
  } catch (e) {
    throw apiMessage(e);
  }
});

final dbrCodesProvider = FutureProvider<List<String>>((ref) async {
  try {
    return await ref.watch(dbrApiProvider).codes();
  } catch (_) {
    return <String>[];
  }
});
