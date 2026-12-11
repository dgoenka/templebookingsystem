import {
  AppBar,
  Box,
  Container,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Toolbar,
  Typography,
} from '@mui/material';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import DashboardIcon from '@mui/icons-material/Dashboard';
import GroupIcon from '@mui/icons-material/Group';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import LogoutIcon from '@mui/icons-material/Logout';
import MenuIcon from '@mui/icons-material/Menu';
import TuneIcon from '@mui/icons-material/Tune';
import Brightness4Icon from '@mui/icons-material/Brightness4';
import Brightness7Icon from '@mui/icons-material/Brightness7';
import { useState } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

/**
 * Organism rendering the Staff Operations Portal navigation bar.
 * Left burger menu holds navigation links on mobile; clicking the username opens the account menu.
 */
export function StaffNavbar({
  colorMode,
  onToggleColorMode,
}: {
  colorMode?: 'light' | 'dark';
  onToggleColorMode?: () => void;
} = {}) {
  const { user, can, logout } = useAuth();
  const location = useLocation();
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);

  const closeNavDrawer = () => setNavDrawerOpen(false);

  return (
    <AppBar position="sticky" elevation={2} color="primary" sx={{ width: '100%' }}>
      <Container maxWidth="lg" sx={{ px: { xs: 1.5, sm: 3 } }}>
        <Toolbar
          disableGutters
          sx={{
            minHeight: { xs: 56, sm: 64 },
            gap: { xs: 0.75, sm: 2 },
            justifyContent: 'space-between',
          }}
        >
          {/* Left: Burger menu + App icon & title */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: { xs: 0.5, sm: 1.25 }, flexGrow: 1, minWidth: 0 }}>
            <IconButton
              color="inherit"
              edge="start"
              size="small"
              aria-label="Open navigation menu"
              onClick={() => setNavDrawerOpen(true)}
            >
              <MenuIcon />
            </IconButton>

            <Drawer anchor="left" open={navDrawerOpen} onClose={closeNavDrawer}>
              <Box sx={{ width: { xs: 'min(300px, 85vw)', sm: 300 } }} role="presentation">
                <Box
                  sx={{
                    p: 2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.5,
                    bgcolor: 'primary.main',
                    color: 'primary.contrastText',
                  }}
                >
                  <Box
                    sx={{
                      width: 44,
                      height: 44,
                      flexShrink: 0,
                      borderRadius: 1.5,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      bgcolor: 'rgba(255,255,255,0.16)',
                    }}
                  >
                    <AdminPanelSettingsIcon sx={{ color: '#FFD54F' }} />
                  </Box>
                  <Box sx={{ minWidth: 0, flexGrow: 1 }}>
                    <Typography variant="subtitle1" fontWeight={700} lineHeight={1.2} noWrap>
                      Temple Staff Portal
                    </Typography>
                    {user && (
                      <>
                        <Typography
                          variant="body2"
                          noWrap
                          title={user.username}
                          sx={{ opacity: 0.95, fontWeight: 600 }}
                        >
                          {user.username}
                        </Typography>
                        <Typography
                          variant="caption"
                          noWrap
                          sx={{ opacity: 0.8, letterSpacing: 0.4, textTransform: 'uppercase' }}
                        >
                          {user.role === 'SENIOR_VOLUNTEER'
                            ? 'Senior Volunteer'
                            : user.role === 'ADMIN'
                              ? 'Admin'
                              : 'Volunteer'}
                        </Typography>
                      </>
                    )}
                  </Box>
                </Box>
                <Divider />
                <List>
                  {can('bookings:read') && user?.role !== 'VOLUNTEER' && (
                    <ListItemButton
                      component={RouterLink}
                      to="/"
                      selected={location.pathname === '/'}
                      onClick={closeNavDrawer}
                    >
                      <ListItemIcon sx={{ minWidth: 40 }}>
                        <DashboardIcon />
                      </ListItemIcon>
                      <ListItemText primary="Dashboard" />
                    </ListItemButton>
                  )}
                  {can('bookings:read') && (
                    <ListItemButton
                      component={RouterLink}
                      to="/door-list"
                      selected={location.pathname === '/door-list'}
                      onClick={closeNavDrawer}
                    >
                      <ListItemIcon sx={{ minWidth: 40 }}>
                        <HowToRegIcon />
                      </ListItemIcon>
                      <ListItemText primary="Door List" />
                    </ListItemButton>
                  )}
                  {can('staff:manage') && (
                    <ListItemButton
                      component={RouterLink}
                      to="/volunteers"
                      selected={location.pathname === '/volunteers'}
                      onClick={closeNavDrawer}
                    >
                      <ListItemIcon sx={{ minWidth: 40 }}>
                        <GroupIcon />
                      </ListItemIcon>
                      <ListItemText primary="Volunteers" />
                    </ListItemButton>
                  )}
                  {can('config:update') && (
                    <ListItemButton
                      component={RouterLink}
                      to="/config"
                      selected={location.pathname === '/config'}
                      onClick={closeNavDrawer}
                    >
                      <ListItemIcon sx={{ minWidth: 40 }}>
                        <TuneIcon />
                      </ListItemIcon>
                      <ListItemText primary="Organizer Config" />
                    </ListItemButton>
                  )}
                  {user && (
                    <>
                      <Divider sx={{ my: 1 }} />
                      <ListItemButton
                        onClick={() => {
                          closeNavDrawer();
                          logout();
                        }}
                      >
                        <ListItemIcon sx={{ minWidth: 40 }}>
                          <LogoutIcon />
                        </ListItemIcon>
                        <ListItemText primary="Sign Out" />
                      </ListItemButton>
                    </>
                  )}
                </List>
              </Box>
            </Drawer>

            <AdminPanelSettingsIcon sx={{ fontSize: { xs: 20, sm: 28 }, color: '#FFD54F', flexShrink: 0 }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography
                variant="h6"
                lineHeight={1.15}
                noWrap
                sx={{ fontSize: { xs: '0.92rem', sm: '1.25rem' }, fontWeight: 700 }}
              >
                Temple Staff Portal
              </Typography>
              <Typography
                variant="caption"
                sx={{ opacity: 0.85, display: { xs: 'none', sm: 'block' } }}
              >
                Door Check-In & Organizer Controls
              </Typography>
            </Box>
          </Box>

          {onToggleColorMode && (
            <IconButton
              color="inherit"
              onClick={onToggleColorMode}
              aria-label={colorMode === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              aria-pressed={colorMode === 'dark'}
              sx={{ ml: 1, flexShrink: 0 }}
            >
              {colorMode === 'dark' ? <Brightness7Icon /> : <Brightness4Icon />}
            </IconButton>
          )}
        </Toolbar>
      </Container>
    </AppBar>
  );
}
