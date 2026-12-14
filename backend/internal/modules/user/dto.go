package user

type UserDTO struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Email      string `json:"email"`
	AvatarKey  string `json:"avatar_key"`
	AvatarURL  string `json:"avatar_url"`
	Status     string `json:"status"`
	StatusText string `json:"status_text"`
}

type UpdateProfileRequest struct {
	Name       *string `json:"name" binding:"omitempty,min=2,max=100"`
	AvatarKey  *string `json:"avatar_key" binding:"omitempty,max=64"`
	Status     *string `json:"status" binding:"omitempty,oneof=available busy away"`
	StatusText *string `json:"status_text" binding:"omitempty,max=140"`
}

func ToDTO(u *User) UserDTO {
	return UserDTO{
		ID:         u.UUID.String(),
		Name:       u.Name,
		Email:      u.Email,
		AvatarKey:  u.AvatarKey,
		AvatarURL:  u.AvatarURL,
		Status:     u.Status,
		StatusText: u.StatusText,
	}
}
