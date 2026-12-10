import {
  AppBar,
  Box,
  Chip,
  Container,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Toolbar,
  Typography,
} from '@mui/material';
import AdminPanelSettingsIcon from '@mui/icons-material/AdminPanelSettings';
import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import DashboardIcon from '@mui/icons-material/Dashboard';
import GroupIcon from '@mui/icons-material/Group';
import HowToRegIcon from '@mui/icons-material/HowToReg';
import LogoutIcon from '@mui/icons-material/Logout';
import MenuIcon from '@mui/icons-material/Menu';
import TuneIcon from '@mui/icons-material/Tune';
import { useState } from 'react';
import { Link as RouterLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

/**
 * Organism rendering the Staff Operations Portal navigation bar.
 * Left burger menu holds navigation links on mobile; clicking the username opens the account menu.
 */
export function StaffNavbar() {
  const { user, can, logout } = useAuth();
  const location = useLocation();
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const [userAnchor, setUserAnchor] = useState<HTMLElement | null>(null);

  const closeNavDrawer = () => setNavDrawerOpen(false);
  const closeUserMenu = () => setUserAnchor(null);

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
              <Box sx={{ width: 260 }} role="presentation">
                <Box
                  sx={{
                    p: 2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 1.25,
                    bgcolor: 'primary.main',
                    color: 'primary.contrastText',
                  }}
                >
                  <AdminPanelSettingsIcon sx={{ color: '#FFD54F' }} />
                  <Box>
                    <Typography variant="subtitle1" fontWeight={700} lineHeight={1.15}>
                      Temple Staff Portal
                    </Typography>
                    {user && (
                      <Typography variant="caption" sx={{ opacity: 0.85 }}>
                        {user.username} ({user.role})
                      </Typography>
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
                      <ListItemIcon>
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
                      <ListItemIcon>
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
                      <ListItemIcon>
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
                      <ListItemIcon>
                        <TuneIcon />
                      </ListItemIcon>
                      <ListItemText primary="Organizer Config" />
                    </ListItemButton>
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

          {/* Right: Username account menu */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexShrink: 0 }}>
            {user && (
              <>
                <Chip
                  size="small"
                  clickable
                  label={user.username}
                  deleteIcon={<ArrowDropDownIcon sx={{ color: '#FFF !important' }} />}
                  onDelete={(e) => setUserAnchor(e.currentTarget as HTMLElement)}
                  onClick={(e) => setUserAnchor(e.currentTarget)}
                  sx={{
                    bgcolor: 'rgba(255,255,255,0.18)',
                    color: '#FFF',
                    maxWidth: { xs: 100, sm: 'none' },
                    fontSize: { xs: '0.72rem', sm: '0.8125rem' },
                    '&:hover': { bgcolor: 'rgba(255,255,255,0.28)' },
                  }}
                />
                <Menu
                  anchorEl={userAnchor}
                  open={Boolean(userAnchor)}
                  onClose={closeUserMenu}
                  anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
                  transformOrigin={{ vertical: 'top', horizontal: 'right' }}
                >
                  <Box sx={{ px: 2, py: 1 }}>
                    <Typography variant="subtitle2" fontWeight={700}>
                      {user.username}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      Role: {user.role}
                    </Typography>
                  </Box>
                  <Divider />
                  <MenuItem
                    onClick={() => {
                      closeUserMenu();
                      logout();
                    }}
                  >
                    <ListItemIcon>
                      <LogoutIcon fontSize="small" />
                    </ListItemIcon>
                    <ListItemText>Sign Out</ListItemText>
                  </MenuItem>
                </Menu>
              </>
            )}
          </Box>
        </Toolbar>
      </Container>
    </AppBar>
  );
}
