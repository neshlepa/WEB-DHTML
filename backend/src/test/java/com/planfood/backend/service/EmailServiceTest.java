package com.planfood.backend.service;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.mail.MailSendException;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.util.ReflectionTestUtils;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class EmailServiceTest {

    @Mock
    private JavaMailSender mailSender;

    @InjectMocks
    private EmailService emailService;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(emailService, "fromAddress", "noreply@planfood.ru");
    }

    @Test
    @DisplayName("Отправка кода подтверждения: корректные получатель, тема и текст с кодом")
    void sendVerificationCode_sendsExpectedMessage() {
        emailService.sendVerificationCode("user@mail.ru", "482910");

        ArgumentCaptor<SimpleMailMessage> captor = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mailSender).send(captor.capture());

        SimpleMailMessage msg = captor.getValue();
        assertEquals("noreply@planfood.ru", msg.getFrom());
        assertArrayEquals(new String[]{"user@mail.ru"}, msg.getTo());
        assertEquals("PlanFood — подтверждение email", msg.getSubject());
        assertNotNull(msg.getText());
        assertTrue(msg.getText().contains("482910"));
        assertTrue(msg.getText().contains("15 минут"));
    }

    @Test
    @DisplayName("Отправка кода сброса пароля: корректные получатель, тема и текст с кодом")
    void sendPasswordResetCode_sendsExpectedMessage() {
        emailService.sendPasswordResetCode("user@mail.ru", "910283");

        ArgumentCaptor<SimpleMailMessage> captor = ArgumentCaptor.forClass(SimpleMailMessage.class);
        verify(mailSender).send(captor.capture());

        SimpleMailMessage msg = captor.getValue();
        assertEquals("noreply@planfood.ru", msg.getFrom());
        assertArrayEquals(new String[]{"user@mail.ru"}, msg.getTo());
        assertEquals("PlanFood — сброс пароля", msg.getSubject());
        assertNotNull(msg.getText());
        assertTrue(msg.getText().contains("910283"));
        assertTrue(msg.getText().contains("15 минут"));
    }

    @Test
    @DisplayName("Ошибка SMTP пробрасывается вызывающему сервису")
    void sendVerificationCode_whenMailSenderFails_propagatesException() {
        doThrow(new MailSendException("SMTP error"))
                .when(mailSender).send(any(SimpleMailMessage.class));

        assertThrows(MailSendException.class,
                () -> emailService.sendVerificationCode("user@mail.ru", "123456"));
    }
}