package com.planfood.backend.security;

import com.planfood.backend.controller.UserController;
import com.planfood.backend.service.UserService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;

import java.util.List;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = UserController.class)
@Import({SecurityConfig.class, JwtFilter.class})
class SecurityConfigTest {

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private CorsConfigurationSource corsConfigurationSource;

    @MockitoBean
    private UserService userService;

    @MockitoBean
    private JwtUtil jwtUtil;

    @Test
    @DisplayName("PasswordEncoder использует BCrypt и корректно сверяет пароли")
    void passwordEncoder_encodesAndMatches() {
        String hash = passwordEncoder.encode("Pass_123");

        assertNotEquals("Pass_123", hash);
        assertTrue(passwordEncoder.matches("Pass_123", hash));
        assertFalse(passwordEncoder.matches("Wrong_123", hash));
    }

    @Test
    @DisplayName("CORS разрешает все источники, основные HTTP-методы и credentials")
    void corsConfigurationSource_configuredProperly() {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/users/profile");
        CorsConfiguration config = corsConfigurationSource.getCorsConfiguration(request);

        assertNotNull(config);
        assertEquals(List.of("*"), config.getAllowedOriginPatterns());
        assertEquals(List.of("GET", "POST", "PUT", "DELETE", "OPTIONS"), config.getAllowedMethods());
        assertEquals(List.of("*"), config.getAllowedHeaders());
        assertEquals(Boolean.TRUE, config.getAllowCredentials());
    }

    @Test
    @DisplayName("Публичные эндпоинты (/login, /register, /verify-email и др.) доступны без токена")
    void publicEndpoints_accessibleWithoutToken() throws Exception {
        mockMvc.perform(post("/api/users/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.ru\",\"password\":\"Pass_123\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(post("/api/users/forgot-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"a@b.ru\"}"))
                .andExpect(status().isOk());
    }

    @Test
    @DisplayName("Защищённый эндпоинт /api/users/profile без токена отклоняется (403)")
    void protectedEndpoint_withoutToken_denied() throws Exception {
        mockMvc.perform(get("/api/users/profile"))
                .andExpect(status().isForbidden());
    }
}