import 'package:flutter/material.dart';

/// Aadrik brand palette -- the single source of truth for every color used
/// across the app. Change a value here to re-theme the whole app; nothing
/// else should hardcode a brand color.
class AppColors {
  AppColors._();

  static const Color primary = Color(0xFF0F172A); // Navy -- headers, primary buttons, icons
  static const Color accent = Color(0xFFF59E0B); // Gold -- highlights/secondary emphasis
  static const Color background = Color(0xFFFFFFFF); // White -- scaffold background
  static const Color card = Color(0xFFE2E8F0); // Light blue-grey -- cards, input fill
  static const Color success = Color(0xFF16A34A); // Green -- success/approved/verified states
}
