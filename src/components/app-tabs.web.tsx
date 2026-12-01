import {
  TabList,
  type TabListProps,
  Tabs,
  TabSlot,
  TabTrigger,
  type TabTriggerSlotProps,
} from "expo-router/ui";
import type { Href } from "expo-router";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import type { ComponentProps } from "react";
import { Pressable, Text, View } from "react-native";

import { useApp } from "@/state/AppContext";
import { dimensions, radius, spacing, typography } from "@/theme";
import { createThemedStyles, usePalette } from "@/theme/styles";

export default function AppTabs() {
  const { currentUser } = useApp();
  const styles = useStyles();

  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      <TabList asChild>
        <CustomTabList>
          <TabTrigger name="home" href="/" asChild>
            <TabButton iconName={{ web: "home" }}>Beranda</TabButton>
          </TabTrigger>
          {currentUser?.role === "assistant" && (
            <TabTrigger
              name="new-session"
              href={"/new-session" as any}
              asChild
            >
              <TabButton iconName={{ web: "add" }}>Tambah Sesi</TabButton>
            </TabTrigger>
          )}
          {currentUser?.role === "student" && (
            <TabTrigger
              name="attendance-history"
              href="/attendance-history"
              asChild
            >
              <TabButton iconName={{ web: "history" }}>Riwayat</TabButton>
            </TabTrigger>
          )}
          {currentUser?.role === "student" && (
            <TabTrigger name="quick-scan" href={"/quick-scan" as Href} asChild>
              <TabButton iconName={{ web: "qr_code_scanner" }}>Pindai QR</TabButton>
            </TabTrigger>
          )}
          {currentUser?.role === "student" && (
            <TabTrigger name="payments" href="/payments" asChild>
              <TabButton iconName={{ web: "payments" }}>Pembayaran</TabButton>
            </TabTrigger>
          )}
          {currentUser?.role !== "student" && (
            <>
              {currentUser?.role === "coordinator" && (
                <>
                  <TabTrigger
                    name="coordinator-classes"
                    href={"/coordinator-classes" as any}
                    asChild
                  >
                    <TabButton iconName={{ web: "school" }}>Kelas</TabButton>
                  </TabTrigger>
                  <TabTrigger
                    name="coordinator-assistants"
                    href={"/coordinator-assistants" as any}
                    asChild
                  >
                    <TabButton iconName={{ web: "group" }}>Asisten</TabButton>
                  </TabTrigger>
                </>
              )}
              <TabTrigger
                name="coordinator-laboratories"
                href={"/coordinator-laboratories" as any}
                asChild
              >
                <TabButton iconName={{ web: "domain" }}>Ruang Lab</TabButton>
              </TabTrigger>
            </>
          )}
          <TabTrigger name="account" href="/account" asChild>
            <TabButton iconName={{ web: "person" }}>Profil</TabButton>
          </TabTrigger>
        </CustomTabList>
      </TabList>
    </Tabs>
  );
}

type TabButtonProps = Omit<TabTriggerSlotProps, "ref"> & Pick<ComponentProps<typeof Pressable>, "ref"> & {
  iconName: SymbolViewProps["name"];
};

export function TabButton({
  children,
  isFocused,
  ref,
  style,
  iconName,
  ...props
}: TabButtonProps) {
  const colors = usePalette();
  const styles = useStyles();

  return (
    <Pressable
      {...props}
      ref={ref}
      accessibilityState={{ ...props.accessibilityState, selected: isFocused }}
      style={(state) => [
        typeof style === "function" ? style(state) : style,
        styles.tabButton,
        isFocused && styles.selectedTab,
        state.pressed && styles.pressed,
      ]}
    >
      <View aria-hidden>
        <SymbolView
          name={iconName}
          tintColor={isFocused ? colors.primary : colors.textMuted}
          size={18}
        />
      </View>
      <Text style={[styles.label, isFocused && styles.selectedLabel]}>{children}</Text>
    </Pressable>
  );
}

export function CustomTabList(props: TabListProps) {
  const styles = useStyles();

  return (
    <View {...props} style={[props.style, styles.tabListContainer]}>
      <View style={styles.innerContainer}>{props.children}</View>
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  root: { flex: 1, minHeight: 0, backgroundColor: colors.background },
  slot: { flex: 1, flexShrink: 1, minHeight: 0 },
  tabListContainer: {
    flexDirection: "column",
    padding: spacing.xs,
    paddingBottom: spacing.sm,
    alignItems: "center",
    flexShrink: 0,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  innerContainer: {
    width: "100%",
    flexDirection: "row",
    gap: spacing.xs,
    maxWidth: dimensions.contentWidth,
  },
  tabButton: {
    flex: 1,
    minWidth: 48,
    minHeight: dimensions.touchTarget,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    paddingVertical: spacing.xs,
    paddingHorizontal: 2,
    borderRadius: radius.md,
  },
  selectedTab: { backgroundColor: colors.primaryLight },
  label: { ...typography.caption, color: colors.textMuted, textAlign: "center" },
  selectedLabel: { color: colors.primary, fontWeight: "700" },
  pressed: {
    opacity: 0.7,
  },
}));
