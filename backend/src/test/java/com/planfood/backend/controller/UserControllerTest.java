package com.planfood.backend.controller;

import com.planfood.backend.dto.*;
import com.planfood.backend.service.UserService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.Disabled;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.ResponseEntity;

import java.security.Principal;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class UserControllerTest {

    @Mock UserService userService;
    @InjectMocks UserController controller;

    private final Principal principal = () -> "u@mail.ru";

    private RegisterRequest register() {
        RegisterRequest r = new RegisterRequest();
        r.setEmail("a@b.ru");
        r.setPassword("Pass_123");
        return r;
    }

    @Disabled("Временно отключено")
    @Test
    @DisplayName("POST /register: успех → 200 и Map с сообщением и email")
    @SuppressWarnings("unchecked")
    void register_success() {
        ResponseEntity<?> resp = controller.register(register());

        assertEquals(200, resp.getStatusCode().value());
        assertNotNull(resp.getBody());
        assertInstanceOf(Map.class, resp.getBody());

        Map<String, Object> body = (Map<String, Object>) resp.getBody();
        assertTrue(body.get("message").toString().contains("Регистрация успешна"));
        assertEquals("a@b.ru", body.get("email"));
        verify(userService).registerUser("a@b.ru", "Pass_123");
    }

    @Test
    @DisplayName("POST /register: ошибка валидации → 400 с текстом ошибки")
    void register_validationError_returns400() {
        doThrow(new IllegalArgumentException("Пользователь с таким email уже существует"))
                .when(userService).registerUser("a@b.ru", "Pass_123");

        ResponseEntity<?> resp = controller.register(register());

        assertEquals(400, resp.getStatusCode().value());
        assertEquals("Пользователь с таким email уже существует", resp.getBody());
    }

    @Test
    @DisplayName("POST /register: внутренняя ошибка → 500 с текстом ошибки")
    void register_runtimeError_returns500() {
        doThrow(new RuntimeException("Ошибка отправки письма"))
                .when(userService).registerUser("a@b.ru", "Pass_123");

        ResponseEntity<?> resp = controller.register(register());

        assertEquals(500, resp.getStatusCode().value());
        assertEquals("Ошибка отправки письма", resp.getBody());
    }

    @Test
    @DisplayName("POST /verify-email: успех → 200")
    void verifyEmail_success() {
        VerifyEmailRequest req = new VerifyEmailRequest();
        req.setEmail("a@b.ru");
        req.setCode("123456");

        ResponseEntity<?> resp = controller.verifyEmail(req);

        assertEquals(200, resp.getStatusCode().value());
        assertEquals("Email успешно подтверждён! Теперь можно войти.", resp.getBody());
        verify(userService).verifyEmail("a@b.ru", "123456");
    }

    @Test
    @DisplayName("POST /verify-email: неверный код → 400")
    void verifyEmail_invalidCode_returns400() {
        VerifyEmailRequest req = new VerifyEmailRequest();
        req.setEmail("a@b.ru");
        req.setCode("000000");
        doThrow(new IllegalArgumentException("Неверный код"))
                .when(userService).verifyEmail("a@b.ru", "000000");

        ResponseEntity<?> resp = controller.verifyEmail(req);

        assertEquals(400, resp.getStatusCode().value());
        assertEquals("Неверный код", resp.getBody());
    }

    @Test
    @DisplayName("POST /resend-verification: успех → 200")
    void resendVerification_success() {
        ResendCodeRequest req = new ResendCodeRequest();
        req.setEmail("a@b.ru");

        ResponseEntity<?> resp = controller.resendVerification(req);

        assertEquals(200, resp.getStatusCode().value());
        assertEquals("Новый код подтверждения отправлен на почту.", resp.getBody());
        verify(userService).resendVerificationCode("a@b.ru");
    }

    @Test
    @DisplayName("POST /login: успех → 200 и JSON с токеном")
    void login_success() {
        LoginRequestDto req = new LoginRequestDto();
        req.setEmail("a@b.ru");
        req.setPassword("Pass_123");
        when(userService.authenticateUser(req)).thenReturn("JWT");

        ResponseEntity<?> resp = controller.login(req);

        assertEquals(200, resp.getStatusCode().value());
        assertNotNull(resp.getBody());
        assertEquals("JWT", ((AuthResponseDto) resp.getBody()).getToken());
    }

    @Test
    @DisplayName("POST /login: email не подтверждён → 403 и объект ошибки")
    @SuppressWarnings("unchecked")
    void login_emailNotVerified_returns403() {
        LoginRequestDto req = new LoginRequestDto();
        req.setEmail("a@b.ru");
        req.setPassword("Pass_123");
        when(userService.authenticateUser(req)).thenThrow(new RuntimeException("EMAIL_NOT_VERIFIED"));

        ResponseEntity<?> resp = controller.login(req);

        assertEquals(403, resp.getStatusCode().value());
        assertInstanceOf(Map.class, resp.getBody());
        Map<String, Object> body = (Map<String, Object>) resp.getBody();
        assertEquals("EMAIL_NOT_VERIFIED", body.get("error"));
        assertEquals("a@b.ru", body.get("email"));
    }

    @Test
    @DisplayName("POST /login: неверные данные → 401 с текстом ошибки")
    void login_badCredentials_returns401() {
        LoginRequestDto req = new LoginRequestDto();
        when(userService.authenticateUser(req)).thenThrow(new RuntimeException("Неверный email или пароль"));

        ResponseEntity<?> resp = controller.login(req);

        assertEquals(401, resp.getStatusCode().value());
        assertEquals("Неверный email или пароль", resp.getBody());
    }

    @Test
    @DisplayName("POST /forgot-password: успех → 200")
    void forgotPassword_success() {
        ForgotPasswordRequest req = new ForgotPasswordRequest();
        req.setEmail("a@b.ru");

        ResponseEntity<?> resp = controller.forgotPassword(req);

        assertEquals(200, resp.getStatusCode().value());
        assertEquals("Код для сброса пароля отправлен на почту.", resp.getBody());
        verify(userService).requestPasswordReset("a@b.ru");
    }

    @Test
    @DisplayName("POST /reset-password: успех → 200")
    void resetPassword_success() {
        ResetPasswordRequest req = new ResetPasswordRequest();
        req.setEmail("a@b.ru");
        req.setCode("123456");
        req.setNewPassword("NewPass_123");

        ResponseEntity<?> resp = controller.resetPassword(req);

        assertEquals(200, resp.getStatusCode().value());
        assertEquals("Пароль успешно изменён! Теперь можно войти.", resp.getBody());
        verify(userService).resetPassword("a@b.ru", "123456", "NewPass_123");
    }

    @Test
    @DisplayName("GET /profile: email берётся из токена (Principal)")
    void getProfile_usesPrincipalEmail() {
        UserProfileDto dto = new UserProfileDto("u@mail.ru", "male", 30, 180, 75.0, Set.of(), Set.of());
        when(userService.getUserProfile("u@mail.ru")).thenReturn(dto);

        ResponseEntity<?> resp = controller.getProfile(principal);

        assertEquals(200, resp.getStatusCode().value());
        assertSame(dto, resp.getBody());
    }

    @Test
    @DisplayName("GET /profile: пользователь не найден → 404")
    void getProfile_notFound_returns404() {
        when(userService.getUserProfile("u@mail.ru")).thenThrow(new RuntimeException("Пользователь не найден"));

        assertEquals(404, controller.getProfile(principal).getStatusCode().value());
    }

    @Test
    @DisplayName("PUT /profile: успех → 200 и обновлённый профиль")
    void updateProfile_success() {
        UserProfileDto in = new UserProfileDto(null, "male", 30, 180, 75.0, Set.of(), Set.of());
        UserProfileDto out = new UserProfileDto("u@mail.ru", "male", 30, 180, 75.0, Set.of(), Set.of());
        when(userService.updateUserProfile("u@mail.ru", in)).thenReturn(out);

        ResponseEntity<?> resp = controller.updateProfile(principal, in);

        assertEquals(200, resp.getStatusCode().value());
        assertSame(out, resp.getBody());
    }

    @Test
    @DisplayName("PUT /profile: ошибка сервиса → 400")
    void updateProfile_error_returns400() {
        UserProfileDto in = new UserProfileDto();
        when(userService.updateUserProfile("u@mail.ru", in)).thenThrow(new RuntimeException("Пользователь не найден"));

        assertEquals(400, controller.updateProfile(principal, in).getStatusCode().value());
    }
}
